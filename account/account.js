(function () {
  "use strict";
  var config = window.JGP_CONFIG;
  var client = config && window.supabase
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;
  var state = { session: null, me: null, authMode: "signin" };
  function byId(id) { return document.getElementById(id); }
  function status(message) { byId("account-status").textContent = message || ""; }
  function authStatus(message) { byId("account-auth-status").textContent = message || ""; }
  function setView(view) {
    byId("account-intro").hidden = view !== "auth";
    byId("account-auth").hidden = view !== "auth";
    byId("account-state").hidden = view !== "state";
    byId("account-app").hidden = view !== "app";
    document.body.setAttribute("data-account-view", view);
  }
  function showAccountState(title, message, canRetry) {
    byId("account-state-title").textContent = title;
    byId("account-state-copy").textContent = message;
    byId("account-state-spinner").hidden = Boolean(canRetry);
    byId("account-retry").hidden = !canRetry;
    setView("state");
  }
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
  function setAuthMode(mode) {
    state.authMode = mode === "create" ? "create" : "signin";
    var creating = state.authMode === "create";
    byId("account-create-fields").hidden = !creating;
    byId("account-sign-in").hidden = creating;
    byId("account-sign-up").hidden = !creating;
    byId("account-magic").hidden = creating;
    byId("account-auth-heading").textContent = creating ? "Create a private passport account" : "Open your passport";
    byId("account-auth-copy").textContent = creating
      ? "Create the adult-managed account first. Your new golfer passport will begin private."
      : "Sign in to continue where your last round left off.";
    byId("account-auth-eyebrow").textContent = creating ? "Start the journey" : "Your account";
    byId("account-mode-prompt").textContent = creating ? "Already have an account?" : "New to Junior Golf Passport?";
    byId("account-mode-toggle").textContent = creating ? "Back to sign in" : "Create an account";
    byId("account-password").autocomplete = creating ? "new-password" : "current-password";
    authStatus("");
  }
  function requireEmail() {
    var email = byId("account-email").value.trim();
    if (!email || !byId("account-email").checkValidity()) {
      byId("account-email").focus();
      throw new Error("Enter a valid email address.");
    }
    return email;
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
  function passportMode(golfer) {
    var mode = golfer.passport_mode || (golfer.visibility === "unlisted" ? "link_only" : golfer.visibility);
    return ["private", "link_only", "public"].indexOf(mode) >= 0 ? mode : "private";
  }
  function modeLabel(mode) {
    return { private: "Private", link_only: "Link-only", public: "Public" }[mode] || "Private";
  }
  function golferInitial(name) {
    return String(name || "G").trim().charAt(0).toUpperCase() || "G";
  }
  function renderPassports() {
    var rows = passportRows();
    var host = byId("account-passports");
    if (!rows.length) {
      host.innerHTML = '<div class="account-empty-state"><span aria-hidden="true">＋</span><div><strong>Create your first passport</strong>' +
        '<p>Add a golfer below to begin a private family golf journal.</p></div></div>';
      return;
    }
    host.innerHTML = rows.map(function (row) {
      var golfer = row.golfers || {};
      var mode = passportMode(golfer);
      var label = modeLabel(mode);
      var location = golfer.home_state ? escapeHtml(golfer.home_state) : "Home course not set";
      return '<article class="account-passport" data-golfer-id="' + escapeHtml(golfer.id) + '">' +
        '<div class="account-passport-top"><span class="account-passport-avatar" aria-hidden="true">' +
        escapeHtml(golferInitial(golfer.display_name)) + '</span><div class="account-passport-copy"><p>Golf passport</p><h2>' +
        escapeHtml(golfer.display_name || "Golfer") + '</h2><span>' + location + '</span></div></div>' +
        '<div class="account-passport-action"><span class="account-privacy-badge account-privacy-' + mode +
        '" data-mode-badge>' + label + '</span><a class="button primary account-open-passport" href="' +
        passportUrl(golfer) + '">Open Passport <span aria-hidden="true">→</span></a></div>' +
        '<details class="account-sharing" data-sharing><summary><span>Sharing &amp; privacy</span><small data-mode-summary>' +
        label + '</small></summary><div class="account-sharing-body"><div class="account-visibility-row">' +
        '<label><span>Who can open this passport?</span><select data-mode><option value="private"' +
        (mode === "private" ? " selected" : "") + '>Private</option><option value="link_only"' +
        (mode === "link_only" ? " selected" : "") + '>Link-only</option><option value="public"' +
        (mode === "public" ? " selected" : "") + '>Public</option></select></label>' +
        '<button class="button secondary" type="button" data-save-mode>Save</button></div>' +
        '<p class="account-sharing-help">Private passports can still be opened through active share links. Revoke a link to stop access through it.</p>' +
        '<button class="button secondary account-create-share" type="button" data-create-share>Create Share Link</button>' +
        '<div class="account-share-list" data-shares><span>Loading active links…</span></div>' +
        '</div></details></article>';
    }).join("");
    host.querySelectorAll("[data-sharing]").forEach(function (panel) {
      panel.addEventListener("toggle", function () {
        if (!panel.open) return;
        var card = panel.closest(".account-passport");
        loadShares(card.getAttribute("data-golfer-id")).catch(function () {});
      });
    });
  }
  async function loadShares(golferId, force) {
    var card = document.querySelector('[data-golfer-id="' + golferId + '"]');
    if (!card) return;
    var host = card.querySelector("[data-shares]");
    if (host.getAttribute("data-loading") === "true") return;
    if (!force && host.getAttribute("data-loaded") === "true") return;
    host.setAttribute("data-loading", "true");
    host.setAttribute("aria-busy", "true");
    host.innerHTML = '<span class="account-share-loading">Loading active links…</span>';
    try {
      var payload = await api("/passports/" + golferId + "/share-tokens");
      var active = (payload.shares || []).filter(function (share) {
        return !share.revoked_at && (!share.expires_at || Date.parse(share.expires_at) > Date.now());
      });
      host.innerHTML = active.length ? active.map(function (share) {
        var expiry = share.expires_at
          ? "Expires " + new Date(share.expires_at).toLocaleDateString()
          : "No expiration";
        return '<div class="account-share-item"><span><strong>' + escapeHtml(share.label || "Private link") +
          '</strong><small>' + escapeHtml(expiry) + '</small></span><button class="account-revoke-share" type="button" aria-label="Revoke ' +
          escapeHtml(share.label || "private link") + '" data-revoke-share="' + escapeHtml(share.id) +
          '">Revoke</button></div>';
      }).join("") : '<span class="account-no-shares">No active share links.</span>';
      host.setAttribute("data-loaded", "true");
    } catch (error) {
      host.removeAttribute("data-loaded");
      host.innerHTML = '<div class="account-share-error"><span>' + escapeHtml(error.message || "Share links could not be loaded.") +
        '</span><button type="button" data-retry-shares>Try again</button></div>';
      throw error;
    } finally {
      host.removeAttribute("data-loading");
      host.removeAttribute("aria-busy");
    }
  }
  async function refresh() {
    state.me = await api("/me");
    var displayName = state.me.profile.display_name || "";
    byId("account-greeting").textContent = displayName ? "Welcome, " + displayName : "Welcome back";
    byId("account-heading").textContent = "Your passports";
    byId("settings-name").value = displayName;
    renderPassports();
    if (!passportRows().length) byId("account-create-panel").open = true;
  }
  async function load() {
    if (!client) {
      showAccountState("Account service unavailable", "Please refresh the page and try again.", true);
      throw new Error("Account service is unavailable.");
    }
    showAccountState("Checking your account", "One moment while we find your passports.", false);
    try {
      var result = await client.auth.getSession();
      if (result.error) throw result.error;
      state.session = result.data.session;
      if (state.session) {
        showAccountState("Opening your passports", "Loading your private account…", false);
        await refresh();
        const params = new URLSearchParams(location.search);
        const returnTo = safeReturnPath(params.get("return"));
        if (returnTo && !returnTo.startsWith("/account/")) {
          location.replace(returnTo);
          return;
        }
        const rows = passportRows();
        if (params.get("open") === "1" && rows.length === 1 && rows[0].golfers) {
          location.replace(passportUrl(rows[0].golfers));
          return;
        }
        window.JgpSaved.list(byId("account-received"), api);
        status("");
        setView("app");
      } else {
        authStatus("");
        setView("auth");
      }
    } catch (error) {
      showAccountState(
        "We couldn't open your account",
        error.message || "Check your connection and try again.",
        true
      );
      throw error;
    }
  }
  async function signIn() {
    authStatus("Signing in…");
    var email = requireEmail();
    var password = byId("account-password").value;
    if (!password) {
      byId("account-password").focus();
      throw new Error("Enter your password, or choose the email sign-in link.");
    }
    var result = await client.auth.signInWithPassword({
      email: email,
      password: password
    });
    if (result.error) throw result.error;
    state.session = result.data.session;
    await load();

  }
  async function signUp() {
    authStatus("Creating your private account…");
    var email = requireEmail();
    var password = byId("account-password").value;
    if (password.length < 12) {
      byId("account-password").focus();
      throw new Error("Create a password with at least 12 characters.");
    }
    if (!byId("account-guardian").checked) {
      byId("account-guardian").focus();
      throw new Error("Confirm that an adult will own and manage this account.");
    }
    var result = await client.auth.signUp({
      email: email,
      password: password,
      options: {
        data: {
          display_name: byId("account-name").value.trim(),
          adult_account_owner: true,
          policy_accepted_at: new Date().toISOString()
        }
      }
    });
    if (result.error) throw result.error;
    authStatus("Check your email to confirm the new account.");
  }
  async function magicLink() {
    var email = requireEmail();
    authStatus("Sending your secure sign-in link…");
    var result = await client.auth.signInWithOtp({
      email: email,
      options: { emailRedirectTo: location.origin + "/account/" + location.search }
    });
    if (result.error) throw result.error;
    authStatus("Magic link sent. Check your email.");
  }
  async function createPassport() {
    var name = byId("new-passport-name").value.trim();
    if (!name) throw new Error("Golfer name is required.");
    const created = await api("/golfers", { method: "POST", body: {
      display_name: name,
      slug: slugify(name) + "-" + Math.random().toString(36).slice(2, 6),
      home_state: byId("new-passport-state").value.trim(),
      passport_mode: "private"
    } });
    if (created.golfer?.slug) {
      location.assign(passportUrl(created.golfer));
      return;
    }
    byId("new-passport-name").value = "";
    byId("new-passport-state").value = "";
    await refresh();
    byId("account-create-panel").open = false;
    status("Private passport created.");
  }
  function run(button, handler, output) {
    button.addEventListener("click", function () {
      var originalText = button.textContent;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      Promise.resolve(handler()).catch(function (error) {
        (output || status)(error.message);
      }).finally(function () {
        button.disabled = false;
        button.setAttribute("aria-busy", "false");
        button.textContent = originalText;
      });
    });
  }
  function runCardAction(button, handler) {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    status("");
    Promise.resolve(handler()).catch(function (error) {
      status(error.message);
    }).finally(function () {
      button.disabled = false;
      button.setAttribute("aria-busy", "false");
    });
  }
  byId("account-auth").addEventListener("submit", function (event) {
    event.preventDefault();
    var button = state.authMode === "create" ? byId("account-sign-up") : byId("account-sign-in");
    if (button.disabled) return;
    button.click();
  });
  run(byId("account-sign-in"), signIn, authStatus);
  run(byId("account-sign-up"), signUp, authStatus);
  run(byId("account-magic"), magicLink, authStatus);
  run(byId("account-retry"), load, function () {});
  byId("account-mode-toggle").addEventListener("click", function () {
    setAuthMode(state.authMode === "create" ? "signin" : "create");
    (state.authMode === "create" ? byId("account-name") : byId("account-email")).focus();
  });
  run(byId("new-passport-save"), createPassport);
  byId("account-create").addEventListener("submit", function (event) {
    event.preventDefault();
    if (!byId("new-passport-save").disabled) byId("new-passport-save").click();
  });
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
  byId("account-settings").addEventListener("submit", function (event) {
    event.preventDefault();
    if (!byId("settings-save").disabled) byId("settings-save").click();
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
      var saveButton = event.target;
      var row = passportRows().find(function (item) { return item.golfers.id === golferId; });
      var selectedMode = card.querySelector("[data-mode]").value;
      runCardAction(saveButton, function () {
        return api("/golfers/" + golferId, { method: "PATCH", body: Object.assign({}, row.golfers, {
          passport_mode: selectedMode
        }) }).then(function () {
          row.golfers.passport_mode = selectedMode;
          var badge = card.querySelector("[data-mode-badge]");
          badge.className = "account-privacy-badge account-privacy-" + selectedMode;
          badge.textContent = modeLabel(selectedMode);
          card.querySelector("[data-mode-summary]").textContent = modeLabel(selectedMode);
          status("Sharing preference saved.");
        });
      });
    }
    if (event.target.matches("[data-create-share]")) {
      var shareButton = event.target;
      runCardAction(shareButton, function () {
        var expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        return api("/passports/" + golferId + "/share-tokens", {
          method: "POST", body: { label: "Family or recruiter link", expires_on: expires }
        }).then(function (payload) {
          var url = payload.share.url;
          var copied = navigator.clipboard && navigator.clipboard.writeText
            ? navigator.clipboard.writeText(url).then(function () {
              status("Private 30-day share link copied.");
            }).catch(function () {
              status("Private share link ready: " + url);
            })
            : Promise.resolve(status("Private share link ready: " + url));
          return copied.then(function () { return loadShares(golferId, true); });
        });
      });
    }
    if (event.target.matches("[data-revoke-share]")) {
      var revokeButton = event.target;
      runCardAction(revokeButton, function () {
        return api("/passports/" + golferId + "/share-tokens/" +
          revokeButton.getAttribute("data-revoke-share") + "/revoke", { method: "POST" })
          .then(function () { status("Share link revoked."); return loadShares(golferId, true); });
      });
    }
    if (event.target.matches("[data-retry-shares]")) {
      loadShares(golferId, true).catch(function () {});
    }
  });
  client && client.auth.onAuthStateChange(function (_event, session) {
    state.session = session;
  });
  var requestedMode = new URLSearchParams(location.search).get("mode");
  setAuthMode(requestedMode === "create" ? "create" : "signin");
  load().catch(function () {});
})();
