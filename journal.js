(function () {
  "use strict";
  const byId = id => document.getElementById(id);
  const query = new URLSearchParams(location.search);
  const tabs = Array.from(document.querySelectorAll("[data-passport-nav]"));
  const menu = byId("switcher");
  const photoRequests = new Map();
  let context, saveSession, observer, linkRequest = 0;
  const pathFor = golfer => golfer.slug === "kara" ? "/Kara/" : "/passport/?golfer=" + encodeURIComponent(golfer.slug);

  function linkTo(parent, text, href) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = text;
    parent.append(link);
    return link;
  }

  function enableSave(session) {
    saveSession = session;
    if (!context || !session || !query.get("share")) return;
    byId("nav-sign-in-link").textContent = "Account";
    byId("nav-sign-in-link").href = "/account/";
    window.JgpSaved.enable(byId("save-shared"), session, "passport", query.get("share"));
  }

  async function refreshLinks() {
    if (!context || !context.owner) return;
    const {state, api, golfer} = context;
    const request = ++linkRequest;
    const host = byId("sent-links");
    const endpoint = "/passports/" + encodeURIComponent(golfer.id) + "/share-tokens";
    host.textContent = "Checking links…";
    try {
      const {shares} = await api(endpoint);
      if (request !== linkRequest) return;
      host.replaceChildren();
      const active = shares.filter(item => !item.revoked_at && (!item.expires_at || Date.parse(item.expires_at) > Date.now()));
      if (!active.length) host.textContent = "No active private links.";
      for (const item of active) {
        const row = document.createElement("div");
        row.className = "link-row";
        const label = document.createElement("div");
        label.textContent = item.label || "Passport link";
        const expiry = document.createElement("small");
        expiry.textContent = item.expires_at ? "Expires " + new Date(item.expires_at).toLocaleDateString() : "No expiry";
        if (item.created_at) expiry.textContent += " · Created " + new Date(item.created_at).toLocaleString();
        label.append(expiry);
        const revoke = document.createElement("button");
        revoke.textContent = "Revoke";
        revoke.onclick = async function () {
          if (!confirm("Stop everyone using this link from opening the passport?")) return;
          revoke.disabled = true;
          try {
            await api(endpoint + "/" + encodeURIComponent(item.id) + "/revoke", {method:"POST", body:{}});
            state.ownerShareUrl = "";
            byId("share-status").textContent = "Link revoked.";
            refreshLinks();
          } catch {
            revoke.disabled = false;
            revoke.textContent = "Try again";
          }
        };
        row.append(label, revoke);
        host.append(row);
      }
    } catch {
      if (request === linkRequest) host.textContent = "Couldn’t check links. Try again from Account & privacy.";
    }
  }

  function show(id, scroll) {
    if (!context) return;
    const {owner, state, redraw, updateUrl} = context;
    if (id.startsWith("post-") && !byId(id) && (state.selectedState || state.selectedCourseKey)) {
      state.selectedCourseKey = state.selectedState = "";
      updateUrl();
      redraw();
    }
    if (id === "all-states") byId("more-states").open = true;
    const target = byId(id === "all-states" ? "more-states" : id);
    const section = target && target.closest(".journal-page");
    let page = section ? section.id : "posts";
    if ((page === "shared" && !owner) || (page === "practice" && tabs[2].hidden)) page = "posts";
    for (const el of document.querySelectorAll(".journal-page")) el.hidden = el.id !== page;
    for (const tab of tabs) {
      if (tab.hash === "#" + page) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    if (page === "courses") {
      const frame = document.querySelector(".profile-map-frame");
      if (!frame.hasAttribute("src")) frame.src = frame.dataset.src;
    }
    if (page === "shared") {
      refreshLinks();
      window.JgpSaved.list(byId("received-links"), context.api);
    }
    if (target && section && page === section.id && target !== section) {
      target.scrollIntoView({block:"start"});
    } else if (scroll) {
      window.scrollTo(0,0);
    }
  }

  function go(id) {
    if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
    show(id, true);
  }

  document.addEventListener("click", event => {
    if (menu && !menu.querySelector("summary").contains(event.target)) menu.open = false;
    const link = event.target.closest('.journal a[href^="#"]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    if (!byId(link.hash.slice(1))?.closest(".journal-page")) return;
    event.preventDefault();
    go(link.hash.slice(1));
  });
  window.addEventListener("hashchange", () => show(location.hash.slice(1),true));
  document.addEventListener("keydown", e => {
    if (menu?.open && e.key === "Escape") {
      menu.open = false;
      byId("switch-name").focus();
    }
  });

  function externalUrl(url) {
    if (!url) return "";
    try {
      const u = new URL(url, "https://maps.google.com");
      return u.protocol === "https:" ? u.href : "";
    } catch { return ""; }
  }

  // A tab can outlive the signature on a lazy-loaded course photo.
  document.addEventListener("error", event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const parent = img.parentElement;
    const hero = parent?.classList.contains("post-hero");
    if (!hero && !img.classList.contains("course-thumbnail")) return;
    const credit = (hero ? parent : img).nextElementSibling;
    if (!credit?.classList.contains("cover-credit")) return;
    credit.remove();
    if (!hero) {
      img.src = "/sample/green.svg";
    } else {
      img.remove();
    }
  }, true);

  // Only request a photo when a story lacking a cover actually comes into view.
  async function courseImage(hero) {
    const {course, coursePhoto} = hero.dataset;
    if (!photoRequests.has(course)) {
      const body = {share:query.get("share"), saved:query.get("saved")};
      photoRequests.set(course, context.api("/posts/" + encodeURIComponent(coursePhoto) + "/course-photo",
        {method:"POST",body,timeoutMs:10000}).catch(() => null));
    }
    const result = await photoRequests.get(course);
    if (!hero.isConnected) return;
    function showMapLink() {
      const record = context.state.publicPassport.memories.find(post => post.id === coursePhoto);
      const place = record?.courses;
      if (!place?.name || hero.parentElement.querySelector(".course-photos-link")) return;
      const name = [place.name,place.city,place.state,place.country].filter(Boolean).join(", ");
      const link = linkTo(hero.parentElement.querySelector(".post-body"),"View course on Google Maps ↗",
        "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name));
      link.className = "course-photos-link";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    if (!result || !externalUrl(result.url)) return showMapLink();
    const photo = new Image();
    photo.alt = hero.querySelector(".hero-course-name").textContent;
    photo.referrerPolicy = "no-referrer";
    const credit = document.createElement("div");
    credit.className = "photo-credit";
    function attribution(name, url, avatar) {
      if (!name) return;
      const element = document.createElement(externalUrl(url) ? "a" : "span");
      element.textContent = name;
      if (element.tagName === "A") {
        element.href = externalUrl(url);
        element.target = "_blank";
        element.rel = "noopener noreferrer";
      }
      if (externalUrl(avatar)) {
        const icon = new Image();
        icon.referrerPolicy = "no-referrer";
        icon.alt = "";
        icon.src = externalUrl(avatar);
        element.prepend(icon);
      }
      credit.append(element);
    }
    attribution("Google Maps", result.source);
    credit.firstChild.translate = false;
    for (const a of result.authors || []) attribution(a.displayName,a.uri,a.photoUri);
    for (const p of result.providers || []) attribution(p.provider,p.providerUri);
    photo.onload = () => {
      hero.append(photo);
      hero.after(credit);
    };
    photo.onerror = showMapLink;
    photo.src = externalUrl(result.url);
  }

  function filter(state) {
    const info = byId("filter-info");
    info.hidden = !state.selectedState && !state.selectedCourseKey;
    info.querySelector("span").textContent = state.selectedCourseKey ?
      byId("course-story-panel").querySelector("h3")?.textContent || "Selected course" : state.selectedState;
    if (observer) observer.disconnect();
    if (window.JGP_SAMPLE || !window.IntersectionObserver) return;
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        courseImage(entry.target);
      }
    });
    document.querySelectorAll("#posts [data-course-photo]").forEach(hero => observer.observe(hero));
  }

  function mount(state, data, api, openQuickAdd, redraw, updateUrl) {
    const golfer = data.golfer;
    const owner = !!(data.owner && state.editableGolfer);
    context = {state, golfer, owner, api, redraw, updateUrl};
    const preview = query.get("preview") === "1";
    const isPublic = golfer.passport_mode === "public";
    const name = golfer.display_name || "Golfer";
    byId("audience").textContent = window.JGP_SAMPLE ? "Fictional sample" : preview ? "Visitor preview" :
      owner ? (isPublic ? "Public passport" : golfer.passport_mode === "link_only" ? "Link only" : "Private passport") :
      isPublic ? "Public passport" : "Shared with you";
    document.querySelector(".profile-summary h1").textContent = name + "’s passport";
    if (tabs[3]) tabs[3].hidden = !owner;
    if (menu) menu.hidden = !owner;
    if (owner) {
      try {
        if (state.session.user?.id) localStorage.setItem("jgp-last-" + state.session.user.id, golfer.slug);
      } catch {}
      byId("switch-name").textContent = name;
      const picker = byId("switch-golfers");
      picker.replaceChildren();
      for (const row of state.me.golfers || []) {
        const g = row.golfers;
        if (g && g.slug !== golfer.slug) linkTo(picker, "Switch to " + g.display_name, pathFor(g));
      }
      byId("share-description").textContent = (isPublic ? "Anyone can see published memories." :
        "Anyone with your 30-day link can see all published memories, including new ones.") +
        " Drafts and private range days stay out of the passport link.";
      const url = new URL(pathFor(golfer),location.origin);
      url.searchParams.set("preview","1");
      byId("preview-link").href = url.href;
      const training = byId("sent-training");
      training.replaceChildren();
      if (data.range_days?.length) {
        linkTo(training,"Manage separate range day links →","#training");
      }
    } else if (preview || query.has("saved") || state.session) {
      byId("nav-sign-in-link").hidden = true;
      const back = byId("back-to-owner");
      back.hidden = false;
      back.textContent = preview ? "Exit preview" : "Account";
      back.href = preview ? pathFor(golfer) + "#shared" : "/account/";
    }
    const lessons = state.publicPassport.memories.filter(post => post.tags?.includes("Practice lesson"));
    tabs[2].hidden = !owner && !lessons.length && !data.goals?.length;
    byId("goals").hidden = !data.goals?.length;
    byId("lessons").hidden = !owner && !lessons.length;
    byId("add-lesson").hidden = !owner;
    byId("add-lesson").onclick = function () {
      openQuickAdd();
      byId("lesson-choice").checked = true;
      byId("quick-add-title").textContent = "Add a practice note";
      byId("note-label").textContent = "What did you learn?";
      byId("quick-add-note").placeholder = "What worked? What will you try next time?";
    };
    const list = byId("lesson-list");
    list.replaceChildren();
    if (!lessons.length) list.textContent = "Keep a note about what worked and what to try next time.";
    for (const post of lessons) {
      const link = linkTo(list, (post.title || "Practice lesson") + " →", "#post-" + post.id);
      const detail = document.createElement("span");
      detail.textContent = [post.played_on,post.story].filter(Boolean).join(" · ");
      link.append(detail);
    }
    byId("journal-content").hidden = false;
    filter(state);
    enableSave(saveSession);
    show(location.hash.slice(1),false);
  }

  window.Journal = {mount,filter,go,enableSave,refreshLinks};
})();
