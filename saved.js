// Saved links point to the original grant, so revocation and expiry still apply.
(function () {
  "use strict";
  function enable(button, session, kind, token) {
    if (!button || !session || !token) return;
    button.hidden = false;
    button.onclick = async function () {
      button.disabled = true;
      button.textContent = "Saving…";
      try {
        const response = await fetch(window.JGP_CONFIG.passportApiBaseUrl + "/saved", {
          method: "POST",
          headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({kind, token})
        });
        if (!response.ok) throw new Error();
        button.textContent = "Saved ✓";
      } catch {
        button.textContent = "Retry save";
        button.disabled = false;
      }
    };
  }

  async function list(host, api) {
    host.textContent = "Checking saved links…";
    try {
      const {saved} = await api("/saved");
      host.replaceChildren();
      if (!saved.length) {
        host.textContent = "Open a family or range link while signed in and tap Save link to keep it here.";
        return;
      }
      for (const item of saved) {
        const row = document.createElement("div");
        row.className = "link-row";
        const link = document.createElement("a");
        const range = item.kind === "range";
        link.href = (range ? "/training/" : "/passport/") + "?saved=" + encodeURIComponent(item.id);
        link.textContent = item.title + (range ? " · Range day" : " · Passport");
        if (item.expires_at) {
          const date = document.createElement("small");
          date.textContent = "Expires " + new Date(item.expires_at).toLocaleDateString();
          link.append(date);
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", "Remove saved link for " + item.title);
        remove.onclick = async function () {
          remove.disabled = true;
          try {
            await api("/saved/" + encodeURIComponent(item.id), {method:"DELETE"});
            list(host, api);
          } catch {
            remove.disabled = false;
            remove.textContent = "Try again";
          }
        };
        row.append(link, remove);
        host.append(row);
      }
    } catch {
      host.textContent = "Saved links are unavailable right now.";
    }
  }
  window.JgpSaved = {enable, list};
})();
