(function () {
  "use strict";
  const { names, image, caption } = window.StateArt;
  const codes = Object.keys(names);
  const byId = id => document.getElementById(id);
  const byName = new Map(codes.map(code => [names[code].toLowerCase(),code]));
  const awards = new Map();
  const posts = new Map();
  let formatDate;
  const book = byId("stamps");
  const dialog = document.createElement("dialog");
  dialog.className = "coin-view";
  dialog.setAttribute("aria-labelledby","coin-name");
  dialog.innerHTML = '<form method="dialog"><button aria-label="Close stamp" class="coin-close">×</button></form>' +
    '<p class="coin-status" id="coin-status"></p><img id="coin-face" width="220" height="220" alt="">' +
    '<h2 id="coin-name"></h2><p id="coin-caption"></p><p id="coin-course"></p>' +
    '<a id="coin-memory" hidden>Open memory →</a>' +
    '<div class="coin-nav"><button type="button" id="coin-prev" aria-label="Previous state">←</button>' +
    '<span id="coin-position"></span><button type="button" id="coin-next" aria-label="Next state">→</button></div>' +
    '<p class="coin-byline">An original stamp by Junior Golf Passport</p>';
  document.body.append(dialog);
  byId("coin-face").src = image(codes[0]);
  let selected = 0;
  function show(code) {
    selected = codes.indexOf(code);
    if (selected < 0) return;
    const row = awards.get(code);
    byId("coin-name").textContent = names[code];
    byId("coin-caption").textContent = caption(code);
    byId("coin-face").src = image(code);
    byId("coin-position").textContent = (selected+1) + " of 50";
    byId("coin-status").textContent = row ? "State stamp earned" : "Still to collect";
    byId("coin-course").textContent = row ?
      [row.course_name, formatDate(row.played_on)].filter(Boolean).join(" · ") :
      "Play a course in " + names[code] + " to earn this stamp.";
    const memory = byId("coin-memory");
    memory.hidden = !row?.post_id || !posts.has(row.post_id);
    memory.href = memory.hidden ? "#stamps" : "#post-" + row.post_id;
    if (!dialog.open) dialog.showModal();
  }
  byId("coin-prev").onclick = () => show(codes[(selected+49)%50]);
  byId("coin-next").onclick = () => show(codes[(selected+1)%50]);
  byId("coin-memory").onclick = e => {
    e.preventDefault();
    dialog.close();
    window.Journal.go(e.currentTarget.hash.slice(1));
  };
  dialog.onkeydown = e => {
    if (e.key === "ArrowLeft") byId("coin-prev").click();
    if (e.key === "ArrowRight") byId("coin-next").click();
  };
  document.addEventListener("click", e => {
    const code = e.target.closest("[data-state-coin]")?.dataset.stateCoin;
    if (code) show(code);
  });

  function marker(code) {
    const img = new Image(108,108);
    img.src = image(code);
    img.alt = "";
    return img;
  }
  function item(code) {
    const button = document.createElement("button");
    const earned = awards.has(code);
    button.type = "button";
    button.className = "coin-item" + (earned ? " earned" : "");
    button.dataset.stateCoin = code;
    button.setAttribute("aria-label", names[code] + (earned ? " stamp earned" : " stamp preview"));
    const label = document.createElement("span");
    label.textContent = names[code];
    button.append(marker(code),label);
    return button;
  }

  // The live API ranks the full history, including rounds outside the current feed.
  // The fictional passport and older API responses use the visible memories.
  function visibleVisits(memories) {
    return memories.map(post => {
      const course = post.courses;
      if (!course || !["course_played","memory","round","tournament"].includes(post.entry_type)) return null;
      if (post.tags?.includes("Practice lesson") && !post.round) return null;
      if (course.country && !/^(us|usa|united states|united states of america)$/i.test(course.country.trim().replaceAll(".",""))) return null;
      const state = (course.state || "").trim();
      const code = state.length === 2 ? state.toUpperCase() : byName.get(state.toLowerCase());
      if (!codes.includes(code)) return null;
      return {code,post_id:post.id,course_name:course.name,played_on:post.played_on};
    }).filter(Boolean);
  }

  function mount(data, memories, date) {
    formatDate = date;
    const rows = Array.isArray(data.state_stamps) ? data.state_stamps : visibleVisits(memories);
    awards.clear();
    posts.clear();
    const available = new Set(memories.map(m=>m.id));
    for (const visit of [...rows].sort((a,b)=>(a.played_on||"9999").localeCompare(b.played_on||"9999"))) {
      if (!codes.includes(visit.code) || awards.has(visit.code)) continue;
      awards.set(visit.code,visit);
      if (available.has(visit.post_id)) posts.set(visit.post_id,visit.code);
    }
    const count = awards.size;
    const earned = Array.from(awards.keys()).reverse();
    const summary = byId("stamp-summary");
    summary.hidden = false;
    const icons = document.createElement("span");
    for (const code of earned.slice(0,3)) icons.append(marker(code));
    summary.replaceChildren(icons, count ? count + " of 50 states →" : "Explore state stamps →");
    byId("stamp-total").textContent = count + " / 50";
    byId("stamp-progress").value = count;
    byId("earned-states").replaceChildren(...earned.map(item));
    byId("stamp-guide").textContent = count === 50 ? "All 50 collected! Tap a stamp to revisit the course." :
      count ? "One stamp for each new state. Tap a stamp to revisit the course." :
        "Save a round in a new state to earn its stamp.";
    const more = byId("more-states");
    function drawAll() {
      if (more.open) byId("all-states").replaceChildren(...codes.map(item));
    }
    more.ontoggle = drawAll;
    drawAll();
    book.hidden = false;
  }
  function forPost(id) {
    const code = posts.get(id);
    if (!code) return "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "post-coin";
    button.dataset.stateCoin = code;
    const label = document.createElement("span");
    label.textContent = names[code] + " stamp earned";
    button.append(marker(code),label);
    return button.outerHTML;
  }
  window.StateStamps = {mount,forPost,codeFor: id => posts.get(id)};
})();
