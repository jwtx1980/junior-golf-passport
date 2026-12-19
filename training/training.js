import { replay, scorecard } from "./practice.js";

const $ = id => document.getElementById(id);
function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
const fmt = (number, places = 1, unit = "") => Number.isFinite(number) ? number.toFixed(places) + unit : "—";
const day = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const config = window.JGP_CONFIG;
const token = new URLSearchParams(location.hash.slice(1)).get("review");
const id = new URLSearchParams(location.search).get("session");
const saved = token === null && new URLSearchParams(location.search).get("saved");
const guest = token !== null || Boolean(saved);
let auth;

async function api(path, body) {
  const headers = { "Content-Type": "application/json" };
  if (!guest || saved) {
    const { data } = await auth.auth.getSession();
    if (!data.session) throw new Error("Sign in to manage this range day.");
    headers.Authorization = "Bearer " + data.session.access_token;
  }
  const response = await fetch(config.passportApiBaseUrl + "/range-days/" + path, {
    method: "POST", headers, body: JSON.stringify(body), cache: "no-store",
    signal: AbortSignal.timeout(30000)
  });
  if (response.status === 404 || response.status === 401 || response.status === 403) {
    throw new Error(guest ? "This link is invalid, expired or revoked. Ask for a new session link." :
      "Sign in with an account that manages this passport.");
  }
  if (!response.ok) throw new Error("Couldn’t reach the session. Please try again.");
  return response.json();
}

// Refresh short-lived media URLs on demand, without replacing the viewed
// report, interrupting the player, or clearing locally entered scores.
let media, refreshAt = 0, pending;
function load() {
  if (!pending) {
    const start = Date.now();
    pending = api("review", saved ? { saved } : guest ? { token } : { id }).then(data => {
      media = data.media;
      refreshAt = start + (data.lifetime - 60) * 1000;
      return data;
    }).finally(() => { pending = null; });
  }
  return pending;
}
async function asset(filename) {
  if (Date.now() >= refreshAt) await load();
  if (!media[filename]) throw new Error("This file is unavailable.");
  return media[filename];
}

function sharing(links) {
  $("manage").hidden = false;
  $("manage").onclick = () => $("share").showModal();
  const hideUrl = () => {
    $("created").hidden = true;
    $("url").value = "";
    $("share-status").textContent = "";
  };
  $("share").onclose = hideUrl;
  function list() {
    $("links").replaceChildren();
    if (!links.length) $("links").append(element("p", "No active links."));
    links.forEach(link => {
      const row = element("div");
      const info = element("div");
      info.append(element("strong", link.label), element("div", "Expires " + day(link.expires_at), "note"));
      const revoke = element("button", "Revoke", "text-link");
      revoke.onclick = async () => {
        if (!confirm("Stop access through this link?")) return;
        revoke.disabled = true;
        try {
          await api(id + "/links/" + link.id + "/revoke", {});
          if ($("url").dataset.link === link.id) hideUrl();
          links = links.filter(item => item.id !== link.id);
          list();
          $("share-status").textContent = "Link revoked.";
        } catch (error) {
          $("share-status").textContent = error.message;
          revoke.disabled = false;
        }
      };
      row.append(info, revoke);
      $("links").append(row);
    });
  }
  list();
  $("create").onsubmit = async event => {
    event.preventDefault();
    const submit = $("create").querySelector("button");
    submit.disabled = true;
    hideUrl();
    try {
      const data = await api(id + "/links", { label: $("label").value });
      $("url").value = location.origin + "/training/#review=" + data.token;
      $("url").dataset.link = data.link.id;
      $("created").hidden = false;
      $("label").value = "";
      links.unshift(data.link);
      list();
      $("copy").focus();
    } catch (error) {
      $("share-status").textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("url").value);
      $("share-status").textContent = "Link copied.";
    } catch {
      $("url").select();
      $("share-status").textContent = "Select Copy to save the link.";
    }
  };
}

function highlights(report) {
  const video = $("video");
  const times = [...report.captions.matchAll(/--> \d\d:(\d\d):(\d\d)/g)];
  if (times.length) $("duration").textContent = Number(times.at(-1)[1]) + ":" + times.at(-1)[2];
  for (const line of report.transcript) $("description").append(element("p", line));
  const captions = element("track");
  captions.kind = "captions";
  captions.srclang = "en";
  captions.label = "English";
  captions.src = URL.createObjectURL(new Blob([report.captions], { type: "text/vtt" }));
  video.append(captions);
  video.onerror = () => {
    $("video-error").textContent = "Playback unavailable. Reopen to retry or read the highlights below.";
    $("description").open = true;
  };
  $("watch").onclick = async () => {
    $("film").showModal();
    $("video-error").textContent = "";
    try {
      const src = await asset("reel.mp4");
      if (!$("film").open) return;
      if (src !== video.src || video.error) video.src = src;
      video.play().catch(() => {}); // Native controls remain available.
    } catch (error) {
      $("video-error").textContent = error.message;
    }
  };
  $("film").onclose = () => video.pause();
  $("preview").onclick = async () => {
    $("still").showModal();
    const img = $("still").querySelector("img");
    const message = $("still").querySelector("p");
    message.textContent = "";
    img.onerror = () => { message.textContent = "Preview unavailable. Close and reopen to retry."; };
    try { img.src = await asset("preview.jpg"); }
    catch (error) { message.textContent = error.message; }
  };
  for (const button of document.querySelectorAll(".close")) {
    button.onclick = () => button.closest("dialog").close();
  }
  for (const type of ["quick", "detailed"]) {
    $(type).onclick = async () => {
      $(type).disabled = true;
      $("download-status").textContent = "";
      try {
        const response = await fetch(await asset(type + "_card.png"));
        if (!response.ok) throw new Error("Card unavailable. Try again.");
        download(await response.blob(), type + "-range-card.png");
      } catch (error) {
        $("download-status").textContent = error.message;
      } finally {
        $(type).disabled = false;
      }
    };
  }
}

function download(blob, filename) {
  const a = element("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function table(head, rows) {
  const t = element("table");
  const header = t.createTHead().insertRow();
  head.forEach(label => header.append(element("th", label)));
  const body = t.createTBody();
  rows.forEach(values => {
    const row = body.insertRow();
    values.forEach((value, i) => {
      const cell = element(i ? "td" : "th", value);
      if (!i) cell.scope = "row";
      row.append(cell);
    });
  });
  return t;
}

function radar({ clubs, coaching, shots, practice: p }) {
  const wood = clubs.find(c => c.club === "5W");
  const driver = clubs.find(c => c.club === "D");
  if (!wood || !driver) {
    $("numbers").hidden = true;
    document.querySelector('[data-jump="numbers"]').hidden = true;
    return;
  }
  $("speed").textContent = "The 5-wood produced " + fmt(coaching.wood_ball_speed_advantage_mph) +
    " mph more ball speed at the median, even though the driver head moved " +
    fmt(driver.club_mph_p50 - wood.club_mph_p50) + " mph faster.";
  $("medians").append(table(["Median", "5-wood · " + wood.n, "Driver · " + driver.n], [
    ["Ball speed", "ball_mph_p50", 2, " mph"], ["Club speed", "club_mph_p50", 2, " mph"],
    ["Launch", "launch_deg_p50", 1, "°"], ["Ball ÷ club", "ratio_p50", 3, ""]
  ].map(([label, key, n, unit]) => [label, fmt(wood[key], n, unit), fmt(driver[key], n, unit)])));

  const data = shots.filter(s => ["5W", "D"].includes(s.club));
  const min = Math.floor(Math.min(p.ball_mph_min, ...data.map(s => s.ball_mph)) / 5) * 5;
  const max = Math.ceil(Math.max(p.ball_mph_min, ...data.map(s => s.ball_mph)) / 5) * 5;
  const high = Math.ceil(Math.max(p.launch_deg_max, ...data.map(s => s.launch_deg)) / 5) * 5;
  const x = mph => 48 + (mph - min) * 356 / (max - min);
  const y = angle => 215 - (angle / high) * 190;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 428 270");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Vertical launch by ball speed for all 5-wood and driver shots");
  function draw(tag, attrs, text) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    svg.append(node);
    return node;
  }
  draw("rect", {x: x(p.ball_mph_min), y: y(p.launch_deg_max), width: 404 - x(p.ball_mph_min),
    height: y(p.launch_deg_min) - y(p.launch_deg_max), fill: "#e0f0db"});
  for (let i = 0; i <= high; i += 5) {
    draw("line", { x1: 48, x2: 404, y1: y(i), y2: y(i), stroke: "#ccd9d0" });
    draw("text", { x: 24, y: y(i) + 5 }, i + "°");
  }
  for (let i = min; i <= max; i += 5) draw("text", { x: x(i), y: 237 }, String(i));
  draw("text", { x: 220, y: 263 }, "Ball speed (mph)");
  for (const s of data) {
    const cx = x(s.ball_mph), cy = y(s.launch_deg);
    const mark = s.club === "D" ?
      draw("rect", { x: cx - 6, y: cy - 6, width: 12, height: 12, transform: "rotate(45 " + cx + " " + cy + ")", fill: "#b95432" }) :
      draw("circle", { cx, cy, r: 7, fill: "#166249" });
    mark.setAttribute("stroke", "white");
    const title = document.createElementNS(svg.namespaceURI, "title");
    title.textContent = s.id + " · " + fmt(s.ball_mph) + " mph · " + fmt(s.launch_deg) + "°";
    mark.append(title);
  }
  $("plot").append(svg);
  $("window").textContent = "The green area marks the driver goal of at least " + p.ball_mph_min +
    " mph with " + p.launch_deg_min + "° to " + p.launch_deg_max + "° of launch. " +
    p.baseline_hit_ids.join(" and ") + " reached it this session.";
}

function yardage(report) {
  const { session, interpretation, clubs, shots, quick_targets } = report;
  $("warning").textContent = interpretation.warning;
  $("model").textContent = session.carry_model + " · " + interpretation.carry +
    " Landings were not measured. Spin was measured on " + session.measured_spin_count +
    " shots. Other spin values are estimates. Even shots within the model’s limits can be inaccurate.";
  const header = element("div", null, "club-line");
  ["Club", "Median", "Middle 50%", "Flagged"].forEach(t => header.append(element("span", t)));
  $("clubs").append(header);
  for (const club of clubs) {
    const item = element("details");
    const row = element("summary", null, "club-line");
    const name = element("span", club.name);
    name.append(element("small", club.n + " shots"));
    row.append(name, element("span", fmt(club.carry_est_yd_p50, 2, " yd")),
      element("span", fmt(club.carry_est_yd_p25) + "–" + fmt(club.carry_est_yd_p75)),
      element("span", club.model_flagged_n + " / " + club.n, club.model_flagged_n ? "flag" : ""));
    const list = shots.filter(s => s.club === club.club);
    const goal = quick_targets.find(t => t.club === club.club);
    item.append(row);
    if (goal) item.append(element("p", goal.target_yd + " yd practice target. " + goal.note));
    const scroll = element("div", null, "scroll");
    scroll.tabIndex = 0;
    scroll.append(table(["Shot", "Ball mph", "Club mph", "Launch", "Spin rpm", "Carry est. yd", "Outside limits"],
      list.map(s => [s.id, fmt(s.ball_mph), fmt(s.club_mph), fmt(s.launch_deg, 2, "°"),
        fmt(s.spin_rpm, 0) + (s.spin_method === "measured" ? " measured" : " est."),
        fmt(s.carry_yd_est, 2), s.model_outside_limits.join(", ") || "None"])));
    item.append(scroll);
    $("clubs").append(item);
    if (goal) {
      const group = element("div");
      group.append(element("dt", club.name), element("dd", goal.target_yd + " yd"));
      $("targets").append(group);
    }
  }
}

async function openReview() {
  if (!guest && !id) throw new Error("Open the complete link from the golfer’s family to view a range day.");
  if (!guest || saved) {
    auth = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    auth.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT") location.reload();
    });
  }
  const { report, links } = await load();
  const { session, coaching, shots, clubs } = report;
  if (guest) {
    $("private").hidden = false;
    if (token && window.supabase) {
      const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: { detectSessionInUrl: false }
      });
      client.auth.getSession().then(({data}) => {
        if (!data.session) return;
        $("private").hidden = true;
        window.JgpSaved.enable($("save-shared"),data.session,"range",token);
      }).catch(() => {});
    }
  }
  else sharing(links);
  $("date").dateTime = session.date;
  $("date").textContent = day(session.date + "T12:00:00");
  $("name").textContent = session.display_name + "’s";
  $("summary").textContent = shots.length + " swings   ·   " + clubs.length + " clubs   ·   " + session.source;
  $("headline").textContent = coaching.headline;
  $("strength").textContent = coaching.strength;
  const best = shots.reduce((a, b) => a.ball_mph > b.ball_mph ? a : b);
  $("fastest").textContent = "Fastest ball   /   " + best.id + "   ·   " + fmt(best.ball_mph) + " mph";
  $("hero").src = await asset("hero.jpg");
  highlights(report);
  replay(report, { $, element, asset, table, fmt });
  radar(report);
  yardage(report);
  scorecard(report, { $, element, download });
  for (const button of document.querySelectorAll("[data-jump]")) {
    button.onclick = () => {
      const target = $(button.dataset.jump);
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      if (target === $("review")) window.scrollTo(0, 0);
      else target.scrollIntoView();
    };
  }
  $("status").hidden = true;
  $("review").hidden = false;
}

openReview().catch(error => {
  $("notice").textContent = error.message;
  $("retry").hidden = false;
  $("retry").onclick = () => location.reload();
  if (!guest && id) {
    $("signin").href = "/account/?return=" + encodeURIComponent(location.pathname + location.search);
    $("signin").hidden = false;
  }
});
