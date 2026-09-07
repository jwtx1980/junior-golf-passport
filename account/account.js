(function () {
  "use strict";
  var config = window.JGP_CONFIG;
  var client = config && window.supabase
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;
  var state = { session: null, me: null };
  function byId(id) { return document.getElementById(id); }
  function status(message) { byId("account-status").textContent = message || ""; }
  function authStatus(message) { byId("account-auth-status").textContent = message || ""; }
  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  function slugify(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function safeReturnPath(value) {
    if (!value || value.charAt(0) !== "/" || value.slice(0, 2) === "//") return "";
    try {
      var target = new URL(value, location.origin);
      if (target.origin !== location.origin) return "";
      return target.pathname + target.search + target.hash;
    } catch (_error) {
      return "";
    }
  }
  async function api(path, options) {
    var response = await fetch(config.passportApiBaseUrl + path, {
      method: options && options.method || "GET",
      headers: {
        Authorization: "Bearer " + state.session.access_token,
        "Content-Type": "application/json"
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var payload = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(payload.error || "Request failed");
    return payload;
  }
  function passportRows() {
    return state.me && Array.isArray(state.me.golfers) ? state.me.golfers : [];
  }
  function passportUrl(golfer) {
    return golfer.slug === "kara" ? "/Kara/" : "/passport/?golfer=" + encodeURIComponent(golfer.slug);
  }
  function renderPassports() {
    var rows = passportRows();
    var host = byId("account-passports");
    if (!rows.length) {
      host.innerHTML = '<p class="empty-state">Create your first private passport below.</p>';
      return;
    }
    host.innerHTML = rows.map(function (row) {
      var golfer = row.golfers || {};
      var mode = golfer.passport_mode || (golfer.visibility === "unlisted" ? "link_only" : golfer.visibility) || "private";
      return '<article class="account-passport" data-golfer-id="' + escapeHtml(golfer.id) + '">' +
        '<div><strong>' + escapeHtml(golfer.display_name) + '</strong><span>' + escapeHtml(golfer.home_state || "") + '</span></div>' +
        '<a class="button primary" href="' + passportUrl(golfer) + '">Open Passport</a>' +
        '<label><span>Visibility</span><select data-mode><option value="private"' + (mode === "private" ? " selected" : "") +
        '>Private</option><option value="link_only"' + (mode === "link_only" ? " selected" : "") +
        '>Link-only</option><option value="public"' + (mode === "public" ? " selected" : "") +
        '>Public</option></select></label>' +
        '<button class="button secondary" type="button" data-save-mode>Save Visibility</button>' +
        '<button class="button secondary" type="button" data-create-share>Create Share Link</button>' +
        '<div class="account-share-list" data-shares><span>Loading share links…</span></div></article>';
    }).join("");
    rows.forEach(function (row) { loadShares(row.golfers.id); });
  }
  async function loadShares(golferId) {
    var payload = await api("/passports/" + golferId + "/share-tokens");
    var card = document.querySelector('[data-golfer-id="' + golferId + '"]');
    if (!card) return;
    var host = card.querySelector("[data-shares]");
    var active = (payload.shares || []).filter(function (share) { return !share.revoked_at; });
    host.innerHTML = active.length ? active.map(function (share) {
      return '<div><span>' + escapeHtml(share.label || "Private link") + '</span><button type="button" data-revoke-share="' +
        escapeHtml(share.id) + '">Revoke</button></div>';
    }).join("") : "<span>No active share links.</span>";
  }
  async function refresh() {
    state.me = await api("/me");
    byId("account-heading").textContent = (state.me.profile.display_name || "Your") + " passports";
    byId("settings-name").value = state.me.profile.display_name || "";
    renderPassports();
  }
  async function load() {
    if (!client) { authStatus("Account service is unavailable."); return; }
    var result = await client.auth.getSession();
    state.session = result.data.session;
    byId("account-auth").hidden = Boolean(state.session);
    byId("account-app").hidden = !state.session;
    if (state.session) await refresh();
  }
  async function signIn() {
    authStatus("Signing in…");
    var result = await client.auth.signInWithPassword({
      email: byId("account-email").value.trim(),
      password: byId("account-password").value
    });
    if (result.error) throw result.error;
    state.session = result.data.session;
    await load();
    var returnTo = safeReturnPath(new URLSearchParams(location.search).get("return"));
    if (returnTo) location.href = returnTo;
  }
  async function signUp() {
    var result = await client.auth.signUp({
      email: byId("account-email").value.trim(),
      password: byId("account-password").value,
      options: { data: { display_name: byId("account-name").value.trim() } }
    });
    if (result.error) throw result.error;
    authStatus("Check your email to confirm the new account.");
  }
  async function magicLink() {
    var result = await client.auth.signInWithOtp({
      email: byId("account-email").value.trim(),
      options: { emailRedirectTo: location.origin + "/account/" }
    });
    if (result.error) throw result.error;
    authStatus("Magic link sent. Check your email.");
  }
  async function createPassport() {
    var name = byId("new-passport-name").value.trim();
    if (!name) throw new Error("Golfer name is required.");
    await api("/golfers", { method: "POST", body: {
      display_name: name,
      slug: slugify(name) + "-" + Math.random().toString(36).slice(2, 6),
      home_state: byId("new-passport-state").value.trim(),
      passport_mode: "private"
    } });
    byId("new-passport-name").value = "";
    byId("new-passport-state").value = "";
    await refresh();
    status("Private passport created.");
  }
  function run(button, handler, output) {
    button.addEventListener("click", function () {
      button.disabled = true;
      Promise.resolve(handler()).catch(function (error) {
        (output || status)(error.message);
      }).finally(function () { button.disabled = false; });
    });
  }
  run(byId("account-sign-in"), signIn, authStatus);
  run(byId("account-sign-up"), signUp, authStatus);
  run(byId("account-magic"), magicLink, authStatus);
  run(byId("new-passport-save"), createPassport);
  run(byId("settings-save"), async function () {
    var name = byId("settings-name").value.trim();
    var password = byId("settings-password").value;
    if (password) {
      await api("/me/password", { method: "POST", body: { password: password } });
      byId("settings-password").value = "";
    }
    if (name) await api("/me", { method: "PATCH", body: { display_name: name } });
    await refresh();
    status("Account settings saved.");
  });
  run(byId("account-sign-out"), async function () {
    await client.auth.signOut();
    state.session = null;
    state.me = null;
    await load();
  });
  byId("account-passports").addEventListener("click", function (event) {
    var card = event.target.closest(".account-passport");
    if (!card) return;
    var golferId = card.getAttribute("data-golfer-id");
    if (event.target.matches("[data-save-mode]")) {
      var row = passportRows().find(function (item) { return item.golfers.id === golferId; });
      api("/golfers/" + golferId, { method: "PATCH", body: Object.assign({}, row.golfers, {
        passport_mode: card.querySelector("[data-mode]").value
      }) }).then(refresh).then(function () { status("Visibility updated."); }).catch(function (e) { status(e.message); });
    }
    if (event.target.matches("[data-create-share]")) {
      api("/passports/" + golferId + "/share-tokens", {
        method: "POST", body: { label: "Family or recruiter link" }
      }).then(function (payload) {
        return navigator.clipboard.writeText(payload.share.url).then(function () {
          status("Private share link copied. It is shown only once.");
          return loadShares(golferId);
        });
      }).catch(function (e) { status(e.message); });
    }
    if (event.target.matches("[data-revoke-share]")) {
      api("/passports/" + golferId + "/share-tokens/" +
        event.target.getAttribute("data-revoke-share") + "/revoke", { method: "POST" })
        .then(function () { status("Share link revoked."); return loadShares(golferId); })
        .catch(function (e) { status(e.message); });
    }
  });
  client && client.auth.onAuthStateChange(function (_event, session) {
    state.session = session;
  });
  load().catch(function (error) { authStatus(error.message); });
})();
