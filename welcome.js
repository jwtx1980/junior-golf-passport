const stamps = document.getElementById("stamp-preview");
if (stamps && window.StateArt) {
  for (const code of ["TX","HI","FL"]) {
    const img = new Image(110,110);
    img.src = window.StateArt.image(code);
    img.alt = window.StateArt.names[code];
    stamps.append(img);
  }
}

// Only a navigation hint. Every passport still requires a fresh access check.
(function () {
  try {
    var ref = new URL(window.JGP_CONFIG.supabaseUrl).hostname.split(".")[0];
    var session = JSON.parse(localStorage.getItem("sb-" + ref + "-auth-token"));
    if (!session || !session.user || !session.refresh_token) return;
    var slug = localStorage.getItem("jgp-last-" + session.user.id);
    var target = slug && /^[a-z0-9-]+$/i.test(slug)
      ? (slug === "kara" ? "/Kara/" : "/passport/?golfer=" + encodeURIComponent(slug))
      : "/account/?open=1";
    document.getElementById("enter").href = "/account/";
    document.getElementById("enter").textContent = "Account";
    document.getElementById("start").href = target;
    document.getElementById("start").textContent = "My passport";
    if (!location.search && !location.hash) location.replace(target);
  } catch (_) { /* Sign in normally when storage is unavailable. */ }
})();
