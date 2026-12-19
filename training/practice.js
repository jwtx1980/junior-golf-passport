// Both views use the same source frame. Only fetch the selected pair of sheets.
export function replay(report, { $, element, asset, table, fmt }) {
  const { replay: r, pairs, shots, clubs, traces } = report;
  const [w, h] = r.tile_px;
  const [x0, y0, width, height] = r.crop_xywh_px;
  const frames = $("scrub");
  frames.min = r.frame_min;
  frames.max = r.frame_max;
  const views = [$("a"), $("b")];
  for (const canvas of views) {
    canvas.width = w;
    canvas.height = h;
  }
  const find = id => shots.find(shot => shot.id === id);
  const club = shot => clubs.find(c => c.club === shot.club).name;
  const seconds = frame => (frame / r.fps).toFixed(2) + " s";
  $("timing").textContent = "Both swings run at " + r.fps + " frames per second in real time. " +
    "At " + seconds(r.last_rest_frame) + " the ball is still at rest. Contact usually falls before the next frame. " +
    "The top of the backswing is approximate. Each trace follows only the visible start of flight.";
  $("caution").textContent = report.coaching.caution;
  let active, images, animation;
  function drawTrace(ctx, points, frame, index) {
    if (!$("trace").checked || frame <= r.first_trace_frame || !points?.length) return;
    const path = points.slice(0, frame - r.first_trace_frame + 1)
      .map(([x, y]) => [(x - x0) * w / width, (y - y0) * h / height]);
    const color = index ? "#58f7c9" : "#fffa66";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const point of path) ctx.lineTo(...point);
    for (const [stroke, size] of [["#0c241b99", 6], [color, 3.5]]) {
      ctx.lineWidth = size;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(...path.at(-1), 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#0c241b";
    ctx.stroke();
  }

  function render(frame) {
    frames.value = frame;
    $("time").textContent = seconds(frame);
    frames.setAttribute("aria-valuetext", seconds(frame));
    const tile = frame - r.frame_min;
    if (images) images.forEach((img, i) => {
      const ctx = views[i].getContext("2d");
      ctx.drawImage(img, (tile % r.columns) * w, Math.floor(tile / r.columns) * h, w, h, 0, 0, w, h);
      drawTrace(ctx, traces[active.shot_ids[i]], frame, i);
    });
    for (const button of $("steps").children) {
      button.setAttribute("aria-pressed", Number(button.dataset.frame) === frame);
    }
  }

  function pause() {
    cancelAnimationFrame(animation);
    animation = null;
    $("play").textContent = "Play ½×";
  }
  $("play").onclick = () => {
    if (animation) return pause();
    const start = performance.now();
    const from = +frames.value >= 80 ? r.frame_min : +frames.value;
    $("play").textContent = "Pause";
    function advance(now) {
      const elapsed = Math.max(0, now - start);
      const frame = Math.min(r.frame_max, from + Math.floor(elapsed * r.fps / 2000));
      render(frame);
      if (frame < r.frame_max) animation = requestAnimationFrame(advance);
      else pause();
    }
    animation = requestAnimationFrame(advance);
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  $("watch").addEventListener("click", pause);
  frames.oninput = () => { pause(); render(+frames.value); };
  $("trace").onchange = () => render(+frames.value);
  for (const [label, frame] of [["Setup", 10], ["Top", 52], ["At rest", r.last_rest_frame],
    ["Launch", r.last_rest_frame + 1], ["Finish", 80]]) {
    const button = element("button", label);
    button.dataset.frame = frame;
    button.onclick = () => { pause(); render(frame); };
    $("steps").append(button);
  }

  function describe(pair, swings) {
    const readings = table(["Reading", ...pair.shot_ids], [
      ["Ball speed", s => fmt(s.ball_mph, 1, " mph")],
      ["Club speed", s => fmt(s.club_mph, 1, " mph")],
      ["Launch", s => fmt(s.launch_deg, 1, "°")],
      ["Ball ÷ club", s => fmt(s.ratio, 3)],
      ["Spin (rpm)", s => fmt(s.spin_rpm, 0) + (s.spin_method === "measured" ? " measured" : " est.")],
      ["Carry est.", s => fmt(s.carry_yd_est, 1, " yd")],
      ["Model", s => s.model_outside_limits.length ? "Flagged" : "In range"]
    ].map(([label, value]) => [label, ...swings.map(value)]));
    $("analysis").replaceChildren(element("p", "JW Golf analysis", "eyebrow"),
      element("h3", pair.title), element("p", pair.observation), readings,
      element("p", pair.comparison), element("p", pair.caution, "note"));
  }

  let selection = 0;
  async function choose(index) {
    pause();
    const request = ++selection;
    active = pairs[index];
    images = null;
    for (const button of $("pairs").children) {
      button.setAttribute("aria-pressed", Number(button.dataset.index) === index);
    }
    $("play").disabled = true;
    $("loading").textContent = "Loading swings…";
    const swings = active.shot_ids.map(find);
    swings.forEach((shot, i) => {
      const label = shot.id + " · " + club(shot);
      $(i ? "right" : "left").textContent = label;
      views[i].setAttribute("aria-label", label + " replay");
      views[i].getContext("2d").clearRect(0, 0, w, h);
    });
    render(active.initial_frame);
    describe(active, swings);
    try {
      const loaded = await Promise.all(swings.map(async shot => {
        const img = new Image();
        img.src = await asset("shot-" + shot.id + ".jpg");
        await img.decode();
        return img;
      }));
      if (selection !== request) return;
      images = loaded;
      render(+frames.value);
      $("play").disabled = false;
      $("loading").textContent = "";
    } catch {
      if (selection === request) $("loading").textContent = "Swings unavailable. Choose this pair again to retry.";
    }
  }

  // Lead with the consecutive woods that illustrate the opening strength.
  const order = pairs.map((_, i) => i).sort((a, b) =>
    Number(pairs[b].shot_ids.every(id => find(id).club === "5W")) -
    Number(pairs[a].shot_ids.every(id => find(id).club === "5W")));
  for (const i of order) {
    const [a, b] = pairs[i].shot_ids.map(find);
    const title = a.club === b.club ? club(a) + " pair" : club(a) + " vs. " + club(b).toLowerCase();
    const button = element("button", title);
    button.append(element("small", a.id + " / " + b.id));
    button.dataset.index = i;
    button.onclick = () => choose(i);
    $("pairs").append(button);
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (!selection) choose(order[0]);
  }, { rootMargin: "240px" });
  observer.observe($("replay"));
}

export function scorecard({ coaching, practice: p }, { $, element, download }) {
  $("experiment").textContent = p.title;
  $("focus").textContent = coaching.focus;
  $("plan").textContent = "Alternate your usual grip with a grip one inch lower for " +
    p.order.length + " drives. Keep " + new Intl.ListFormat("en").format(p.constants) + " the same.";
  $("criteria").textContent = "Score one point for at least " + p.ball_mph_min +
    " mph ball speed and a launch of " + p.launch_deg_min + "° through " + p.launch_deg_max +
    "°. This session, " + p.baseline_hit_ids.length + " of " + p.baseline_attempts + " drives met both goals.";
  $("repeat").textContent = "Repeat the shorter grip only if it scores at least " +
    p.repeat_if_shorter_hits_at_least + " points and beats the normal grip. " + p.scope;
  const rows = p.order.map((grip, i) => {
    const name = grip === "normal" ? "Normal" : "1 inch down";
    const row = $("rows").insertRow();
    row.insertCell().textContent = i + 1;
    row.insertCell().textContent = name;
    const inputs = ["Ball speed (mph)", "Launch (degrees)"].map((label, j) => {
      const input = element("input");
      input.type = "number";
      input.inputMode = "decimal";
      input.step = "any";
      input.min = j ? -90 : 0;
      input.max = j ? 90 : 250;
      input.setAttribute("aria-label", "Drive " + (i + 1) + " " + name + " " + label);
      row.insertCell().append(input);
      return input;
    });
    return { name, inputs, output: row.insertCell() };
  });
  function score() {
    const csv = [["Shot", "Grip", "Ball_mph", "Launch_deg", "Point"]];
    let missing = 0;
    const points = [0, 0], counts = [0, 0];
    rows.forEach(({ name, inputs, output }, i) => {
      const group = Number(p.order[i] !== "normal");
      const [speed, angle] = inputs.map(field => field.validity.valid ? field.valueAsNumber : NaN);
      const valid = Number.isFinite(speed) && Number.isFinite(angle);
      const hit = Number(speed >= p.ball_mph_min && angle >= p.launch_deg_min && angle <= p.launch_deg_max);
      if (valid) { points[group] += hit; counts[group]++; }
      else missing++;
      output.textContent = valid ? hit : "–";
      csv.push([i + 1, name, Number.isFinite(speed) ? speed : "", Number.isFinite(angle) ? angle : "", valid ? hit : ""]);
    });
    const repeat = points[1] >= p.repeat_if_shorter_hits_at_least && points[1] > points[0];
    const message = missing ? "Complete " + missing + " more " + (missing === 1 ? "drive." : "drives.") :
      repeat ? "Repeat the shorter grip another day." : "Stay with the normal grip for now.";
    $("result").textContent = "Normal " + points[0] + "/" + counts[0] + " · Shorter " +
      points[1] + "/" + counts[1] + " — " + message;
    return csv;
  }
  $("rows").oninput = score;
  $("save").onclick = () => {
    const csv = score().map(row => row.join(",")).join("\r\n") + "\r\n";
    download(new Blob([csv], { type: "text/csv;charset=utf-8" }), "driver-test.csv");
  };
  $("clear").onclick = () => {
    if (!confirm("Clear these practice scores?")) return;
    rows.forEach(row => row.inputs.forEach(input => { input.value = ""; }));
    score();
  };
  score();
}
