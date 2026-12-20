(function () {
  var shareButton = document.getElementById("share-button");
  var shareStatus = document.getElementById("share-status");
  var config = window.JGP_CONFIG;
  var supabaseFactory = window.supabase;
  var authClient = config && supabaseFactory
    ? supabaseFactory.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;
  var profileState = {
    session: null,
    me: null,
    editableGolfer: null,
    features: null,
    courseCandidate: null,
    publicPassport: null,
    ownerEntries: null,
    selectedState: "",
    selectedCourseKey: "",
    editingEntry: null,
    editingPhoto: null,
    addingPhotoToEntry: null,
    baseReviewTags: [],
    reviewTags: [],
    profilePhotoSaving: false,
    quickPhotoPreviewUrl: "",
    reviewPhotoPreviewUrl: "",
    pendingQuickCourseId: null,
    pendingQuickCourseResolved: false,
    pendingQuickPostId: "",
    pendingQuickUploadedCount: 0,
    pendingQuickAchievementsSaved: false,
    ownerShareUrl: "",
    quickSaveInFlight: false,
    quickAiInFlight: false,
    photoEditSaving: false,
    passportLoadInFlight: false
  };
  var quick = {
    open: document.getElementById("quick-add-open"),
    signIn: document.getElementById("profile-sign-in-link"),
    backdrop: document.getElementById("quick-add-backdrop"),
    close: document.getElementById("quick-add-close"),
    compose: document.getElementById("quick-add-compose"),
    reviewPanel: document.getElementById("quick-review-panel"),
    photoEditPanel: document.getElementById("quick-photo-edit-panel"),
    date: document.getElementById("quick-add-date"),
    course: document.getElementById("quick-add-course"),
    note: document.getElementById("quick-add-note"),
    photo: document.getElementById("quick-add-photo"),
    photoPreview: document.getElementById("quick-photo-preview"),
    saveManual: document.getElementById("quick-save-manual"),
    copyAiPrompt: document.getElementById("quick-copy-ai-prompt"),
    draftAi: document.getElementById("quick-draft-ai"),
    composeStatus: document.getElementById("quick-compose-status"),
    editCompose: document.getElementById("quick-edit-compose"),
    reviewCourse: document.getElementById("quick-review-course"),
    reviewCity: document.getElementById("quick-review-city"),
    reviewState: document.getElementById("quick-review-state"),
    reviewDate: document.getElementById("quick-review-date"),
    reviewTitle: document.getElementById("quick-review-title"),
    reviewStory: document.getElementById("quick-review-story"),
    reviewScore: document.getElementById("quick-review-score"),
    reviewHoles: document.getElementById("quick-review-holes"),
    reviewTees: document.getElementById("quick-review-tees"),
    reviewEvent: document.getElementById("quick-review-event"),
    reviewDivision: document.getElementById("quick-review-division"),
    reviewFinish: document.getElementById("quick-review-finish"),
    ribbons: document.getElementById("quick-ribbon-suggestions"),
    reviewCaption: document.getElementById("quick-review-caption"),
    reviewPhoto: document.getElementById("quick-review-photo"),
    reviewPhotoPreview: document.getElementById("quick-review-photo-preview"),
    reviewPublication: document.getElementById("quick-review-publication"),
    saveReview: document.getElementById("quick-save-review"),
    photoEditCaption: document.getElementById("quick-photo-edit-caption"),
    photoEditFile: document.getElementById("quick-photo-edit-file"),
    photoEditCancel: document.getElementById("quick-photo-edit-cancel"),
    photoEditDelete: document.getElementById("quick-photo-edit-delete"),
    photoEditSave: document.getElementById("quick-photo-edit-save"),
    photoEditStatus: document.getElementById("quick-photo-edit-status"),
    photoEditHeading: document.getElementById("quick-photo-edit-heading"),
    photoEditLabel: document.getElementById("quick-photo-edit-label"),
    photoEditHint: document.getElementById("quick-photo-edit-hint"),
    status: document.getElementById("quick-add-status")
  };
  var profileUi = {
    photoButton: document.getElementById("profile-photo-button"),
    photoInput: document.getElementById("profile-photo-input"),
    photoModal: document.getElementById("profile-photo-modal"),
    photoModalClose: document.getElementById("profile-photo-modal-close"),
    photoModalImage: document.getElementById("profile-photo-modal-image"),
    photoModalName: document.getElementById("profile-photo-modal-name"),
    photoModalMeta: document.getElementById("profile-photo-modal-meta"),
    photoModalBio: document.getElementById("profile-photo-modal-bio"),
    editOpen: document.getElementById("profile-edit-open"),
    accountLink: document.getElementById("profile-account-link"),
    signOut: document.getElementById("profile-sign-out"),
    ownerForm: document.getElementById("profile-owner-form"),
    editName: document.getElementById("profile-edit-name"),
    editState: document.getElementById("profile-edit-state"),
    editHeadline: document.getElementById("profile-edit-headline"),
    editBio: document.getElementById("profile-edit-bio"),
    editMode: document.getElementById("profile-edit-mode"),
    editStatus: document.getElementById("profile-edit-status"),
    changePhoto: document.getElementById("profile-change-photo")
  };
  var PROFILE_PHOTO_CAPTION = "Profile photo";
  var MAX_PHOTO_DIMENSION = 1600;
  var PHOTO_JPEG_QUALITY = 0.82;
  var PROFILE_PHOTO_MAX_DIMENSION = 800;
  var PROFILE_PHOTO_JPEG_QUALITY = 0.78;
  var params = new URLSearchParams(location.search);
  var previewMode = params.get("preview") === "1";
  var visitorMode = previewMode || params.has("share") || params.has("saved") || Boolean(window.JGP_SAMPLE);
  var PASSPORT_LOAD_TIMEOUT_MS = 15000;
  var PHOTO_LOAD_TIMEOUT_MS = 20000;

  function uniqueBy(items, keyFn) {
    var seen = {};
    return items.filter(function (item) {
      var key = keyFn(item);
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function setText(node, value) {
    if (node) node.textContent = value || "";
  }

  function setHidden(node, hidden) {
    if (node) node.hidden = Boolean(hidden);
  }

  function setQuickStatus(message, state) {
    [quick.status, quick.composeStatus].forEach(function (node) {
      setText(node, message);
      if (!node) return;
      if (state) node.dataset.state = state;
      else delete node.dataset.state;
    });
  }

  function setQuickAiBusy(busy) {
    profileState.quickAiInFlight = Boolean(busy);
    if (!quick.draftAi) return;
    quick.draftAi.disabled = Boolean(busy);
    quick.draftAi.setAttribute("aria-busy", busy ? "true" : "false");
    quick.draftAi.textContent = busy ? "Drafting with AI..." : "Draft with AI";
  }

  function resetPendingQuickSave() {
    profileState.pendingQuickCourseId = null;
    profileState.pendingQuickCourseResolved = false;
    profileState.pendingQuickPostId = "";
    profileState.pendingQuickUploadedCount = 0;
    profileState.pendingQuickAchievementsSaved = false;
  }

  function setQuickSaveBusy(busy) {
    profileState.quickSaveInFlight = Boolean(busy);
    if (!quick.saveReview) return;
    quick.saveReview.disabled = Boolean(busy);
    quick.saveReview.setAttribute("aria-busy", busy ? "true" : "false");
    quick.saveReview.textContent = busy
      ? "Saving..."
      : (quick.reviewPublication.value === "shared" ? "Save & publish" : "Save private draft");
  }

  function setPhotoEditStatus(message) {
    setText(quick.photoEditStatus, message);
  }

  function setPhotoEditBusy(busy) {
    profileState.photoEditSaving = Boolean(busy);
    if (quick.photoEditSave) {
      quick.photoEditSave.disabled = Boolean(busy);
      quick.photoEditSave.setAttribute("aria-busy", busy ? "true" : "false");
      quick.photoEditSave.textContent = busy ? "Saving Photo..." : "Save Photo";
    }
    if (quick.photoEditDelete) quick.photoEditDelete.disabled = Boolean(busy);
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    if (!timeoutMs) return fetch(url, options);
    var requestOptions = Object.assign({}, options || {});
    var externalSignal = requestOptions.signal;
    var controller = new AbortController();
    var timedOut = false;
    var forwardAbort = function () { controller.abort(); };
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", forwardAbort, { once: true });
    }
    var timeout = window.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    requestOptions.signal = controller.signal;
    return fetch(url, requestOptions).catch(function (error) {
      if (!timedOut) throw error;
      var timeoutError = new Error("Request timed out");
      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }).finally(function () {
      window.clearTimeout(timeout);
      if (externalSignal) externalSignal.removeEventListener("abort", forwardAbort);
    });
  }

  function authHeaders() {
    return {
      ...(profileState.session ? {Authorization: "Bearer " + profileState.session.access_token} : {}),
      apikey: config.supabaseAnonKey,
      "Content-Type": "application/json"
    };
  }

  function secureAssetUrl(value) {
    if (!value) return value;
    try {
      var url = new URL(value);
      if (
        url.protocol === "http:" &&
        !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
      ) {
        url.protocol = "https:";
      }
      return url.toString();
    } catch (error) {
      return value;
    }
  }

  async function api(path, options) {
    var response = await fetchWithTimeout(config.passportApiBaseUrl + path, {
      method: options && options.method ? options.method : "GET",
      headers: authHeaders(),
      body: options && options.body ? JSON.stringify(options.body) : undefined,
      signal: options && options.signal ? options.signal : undefined
    }, options && options.timeoutMs);
    var payload = await response.json().catch(function () {
      return {};
    });
    if (!response.ok) {
      var requestError = new Error(payload.error || "Request failed");
      requestError.status = response.status;
      throw requestError;
    }
    return payload;
  }

  async function publicApi(path) {
    var response = await fetch(config.passportApiBaseUrl + path);
    var payload = await response.json().catch(function () {
      return {};
    });
    if (!response.ok) throw new Error(payload.error || "API request failed");
    return payload;
  }

  function coursePlace(course) {
    return [course.city, course.state].filter(Boolean).join(", ");
  }

  var stateCodeByName = {
    alabama: "AL",
    alaska: "AK",
    arizona: "AZ",
    arkansas: "AR",
    california: "CA",
    colorado: "CO",
    connecticut: "CT",
    delaware: "DE",
    florida: "FL",
    georgia: "GA",
    hawaii: "HI",
    idaho: "ID",
    illinois: "IL",
    indiana: "IN",
    iowa: "IA",
    kansas: "KS",
    kentucky: "KY",
    louisiana: "LA",
    maine: "ME",
    maryland: "MD",
    massachusetts: "MA",
    michigan: "MI",
    minnesota: "MN",
    mississippi: "MS",
    missouri: "MO",
    montana: "MT",
    nebraska: "NE",
    nevada: "NV",
    "new hampshire": "NH",
    "new jersey": "NJ",
    "new mexico": "NM",
    "new york": "NY",
    "north carolina": "NC",
    "north dakota": "ND",
    ohio: "OH",
    oklahoma: "OK",
    oregon: "OR",
    pennsylvania: "PA",
    "rhode island": "RI",
    "south carolina": "SC",
    "south dakota": "SD",
    tennessee: "TN",
    texas: "TX",
    utah: "UT",
    vermont: "VT",
    virginia: "VA",
    washington: "WA",
    "west virginia": "WV",
    wisconsin: "WI",
    wyoming: "WY",
    alberta: "AB",
    "british columbia": "BC",
    manitoba: "MB",
    "new brunswick": "NB",
    "newfoundland and labrador": "NL",
    "nova scotia": "NS",
    ontario: "ON",
    "prince edward island": "PE",
    quebec: "QC",
    saskatchewan: "SK",
    "northwest territories": "NT",
    nunavut: "NU",
    yukon: "YT"
  };
  var canadianProvinceCodes = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];

  function courseVerificationLabel(course) {
    var hasPin = Number.isFinite(Number(course.latitude)) && Number.isFinite(Number(course.longitude));
    var status = String(course.verification_status || "manual").replace(/_/g, " ");
    return hasPin ? status + " pin" : status;
  }

  function emptyCard(message) {
    return '<p class="empty-state">' + escapeHtml(message) + "</p>";
  }

  function uniqueStrings(items) {
    var seen = {};
    return (items || []).map(function (item) {
      return String(item || "").trim();
    }).filter(function (item) {
      var key = item.toLowerCase();
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function golferFirstName(golfer) {
    return String(golfer && golfer.display_name || "This golfer").split(" ")[0] || "This golfer";
  }

  function initialsForName(name) {
    return String(name || "JGP")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(function (part) {
        return part.charAt(0).toUpperCase();
      })
      .join("") || "J";
  }

  function isProfilePhoto(photo) {
    if (!photo) return false;
    return String(photo.caption || "").trim().toLowerCase() === PROFILE_PHOTO_CAPTION.toLowerCase() ||
      String(photo.storage_path || "").indexOf("/profile/") !== -1;
  }

  function profilePhotoFromData(data) {
    var photos = data && Array.isArray(data.photos) ? data.photos : [];
    return photos.find(isProfilePhoto) || null;
  }

  function setProfilePhotoElement(element, golfer, photo) {
    if (!element) return;
    var initials = initialsForName(golfer && golfer.display_name);
    element.textContent = initials;
    element.style.backgroundImage = "";
    element.classList.remove("has-image");
    if (photo && photo.signed_url) {
      element.textContent = "";
      element.style.backgroundImage = 'url("' + String(photo.signed_url).replace(/"/g, "%22") + '")';
      element.classList.add("has-image");
    }
  }


  function recordCourse(record) {
    return record && record.courses ? record.courses : null;
  }

  function collectCourses(data) {
    var records = []
      .concat(data.rounds || [])
      .concat(data.memories || [])
      .concat(data.achievements || [])
      .concat(data.tournaments || []);
    var directCourses = Array.isArray(data.courses) ? data.courses : [];
    return uniqueBy(directCourses.concat(records.map(recordCourse).filter(Boolean)), function (course) {
      return course.id || [course.name, course.city, course.state].join("|");
    });
  }

  function stateCode(course) {
    return normalizeStateCode(course && course.state);
  }

  function normalizeStateCode(value) {
    var text = String(value || "").trim();
    if (!text) return "";
    if (text.length === 2) return text.toUpperCase();
    return stateCodeByName[text.toLowerCase()] || text.slice(0, 2).toUpperCase();
  }

  function courseKey(course) {
    if (!course) return "";
    return course.id || [
      comparable(course.name),
      comparable(course.city),
      normalizeStateCode(course.state)
    ].join("|");
  }

  function recordMatchesCourse(record, course) {
    var recordCourseValue = recordCourse(record);
    return courseKey(recordCourseValue) === courseKey(course);
  }

  function dateLabel(record) {
    return record.played_on || record.achieved_on || record.occurred_on || record.created_at || record.updated_at || "";
  }

  function entryLabel(kind, record) {
    if (kind === "rounds") return "Round";
    if (kind === "achievements") return "Achievement";
    if (kind === "tournaments") return "Tournament";
    if (record && record.entry_type === "course_played") return "Passport stamp";
    return "Memory";
  }

  function courseEntries(course, data) {
    var groups = [
      { kind: "memories", records: data.memories || [] },
      { kind: "rounds", records: data.rounds || [] },
      { kind: "achievements", records: data.achievements || [] },
      { kind: "tournaments", records: data.tournaments || [] }
    ];
    return groups.reduce(function (entries, group) {
      group.records.forEach(function (record) {
        if (!recordMatchesCourse(record, course)) return;
        entries.push({
          kind: group.kind,
          record: record,
          label: entryLabel(group.kind, record),
          title: record.title || record.event_name || record.courses && record.courses.name || course.name,
          story: record.story || record.notes || record.value || record.finish || "",
          date: dateLabel(record)
        });
      });
      return entries;
    }, []).sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
  }

  function photosForEntries(entries, data) {
    var entryIds = entries.map(function (entry) {
      return entry.record && entry.record.id;
    }).filter(Boolean);
    return (data.photos || []).filter(function (photo) {
      return photo.linked_type && photo.linked_id && entryIds.includes(photo.linked_id);
    });
  }

  function linkedTypeForEntryKind(kind) {
    return {
      rounds: "round",
      memories: "memory",
      achievements: "achievement",
      tournaments: "tournament"
    }[kind] || "memory";
  }

  function photosForEntry(entry) {
    if (entry && Array.isArray(entry.previewPhotos)) return entry.previewPhotos;
    var data = profileState.publicPassport;
    if (!data || !entry || !entry.record || !entry.record.id) return [];
    var linkedType = linkedTypeForEntryKind(entry.kind);
    return (data.photos || []).filter(function (photo) {
      return !isProfilePhoto(photo) &&
        photo.linked_id === entry.record.id &&
        (!photo.linked_type || photo.linked_type === linkedType);
    });
  }

  function renderStateFilters(courses) {
    var row = document.querySelector(".course-chip-row");
    if (!row) return;
    var states = uniqueBy(courses, function (course) {
      return normalizeStateCode(course.state);
    }).sort(function (a, b) {
      return normalizeStateCode(a.state).localeCompare(normalizeStateCode(b.state));
    });
    if (!states.length) {
      row.innerHTML = "";
      return;
    }
    row.innerHTML = [
      '<button type="button" class="' + (profileState.selectedState ? "" : "is-active") + '" data-state-filter="">All</button>'
    ].concat(states.map(function (course) {
      var code = normalizeStateCode(course.state);
      return '<button type="button" class="' + (profileState.selectedState === code ? "is-active" : "") +
        '" data-state-filter="' + escapeHtml(code) + '">' + escapeHtml(code) + '</button>';
    })).join("");
  }

  function editableKind(kind) {
    return ["memories", "rounds", "achievements", "tournaments"].includes(kind);
  }

  // Restrict fallback images to the current passport and its published stories.
  function otherVisit(course) {
    var data = profileState.publicPassport;
    if (!course.id || !data) return null;
    for (var post of data.memories) {
      if (post.courses?.id !== course.id || (!window.JGP_SAMPLE && post.publication_status !== "shared")) continue;
      var photo = photosForEntry({ kind:"memories", record:post }).find(function (row) { return row.signed_url; });
      if (photo) return {url:photo.signed_url,date:post.played_on};
    }
    return null;
  }

  function readableDate(value) {
    if (!value) return "";
    var date = new Date(String(value).slice(0,10) + "T12:00:00");
    return isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-US", {month:"short",day:"numeric",year:"numeric"});
  }

  function courseCredit(course) {
    var cover = course.cover;
    if (!cover) return "";
    function creditLink(text, href) {
      if (!/^https:\/\//i.test(href)) return escapeHtml(text);
      return '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(text) + '</a>';
    }
    var license = cover.license === "https://creativecommons.org/licenses/by/2.0/" ? "CC BY 2.0" : "License";
    return '<div class="photo-credit cover-credit">' + creditLink(cover.credit, cover.source) +
      (cover.license ? creditLink(license, cover.license) : "") + '</div>';
  }

  function renderCourseCards(courses, golfer) {
    var grid = document.querySelector(".course-card-grid");
    if (!grid) return;

    if (!courses.length) {
      grid.innerHTML = emptyCard("Approved course stamps will appear here as " + golferFirstName(golfer) + " builds this passport.");
      return;
    }

    renderStateFilters(courses);
    var visibleCourses = profileState.selectedState
      ? courses.filter(function (course) { return normalizeStateCode(course.state) === profileState.selectedState; })
      : courses;
    if (!visibleCourses.some(function (course) { return courseKey(course) === profileState.selectedCourseKey; })) {
      profileState.selectedCourseKey = "";
    }

    grid.innerHTML = visibleCourses.map(function (course) {
      var selected = courseKey(course) === profileState.selectedCourseKey;
      var visits = courseEntries(course,profileState.publicPassport);
      var image = course.photo_url || otherVisit(course)?.url;
      return [
        '<article class="' + (selected ? "is-selected" : "") + '">',
        image ? '<img class="course-thumbnail" loading="lazy" decoding="async" src="' + escapeHtml(image) +
          '" alt="' + escapeHtml(course.name) + '">' + courseCredit(course) :
          "<span>" + escapeHtml(stateCode(course)) + "</span>",
        "<div>",
        "<h3>" + escapeHtml(course.name) + "</h3>",
        "<p>" + escapeHtml(coursePlace(course)) + "</p>",
        '<p class="course-verification">' + (visits.length ? visits.length + (visits.length === 1 ? " memory" : " memories") :
          escapeHtml(courseVerificationLabel(course))) + "</p>",
        '<button class="course-select-button" type="button" data-course-key="' + escapeHtml(courseKey(course)) + '">View Stories</button>',
        "</div>",
        "</article>"
      ].join("");
    }).join("");
  }

  var STAMP_MAP = {
    __proto__: null,
    "course stamp": "course-played", "achievement": "achievement",
    "new state": "new-state",
    "first birdie": "first-birdie",
    "first eagle": "first-eagle",
    "hole in one": "hole-in-one",
    "broke 100": "broke-100",
    "broke 90": "broke-90",
    "broke 80": "broke-80",
    "broke 70": "broke-70",
    "personal best": "personal-best",
    "tournament moment": "tournament",
    "memorable drive": "memorable-drive",
    "sand crab": "bunker", "splash club": "splash", "rough day": "gopher", "putt wizard": "putt",
    "practice lesson": "range", "round played": "round-played", "memory": "memory"
  };

  function stampForEntry(entry) {
    var record = entry.record;
    var tags = Array.isArray(record.tags) ? record.tags : [];
    for (var i = 0; i < tags.length; i++) {
      if (tags[i].toLowerCase() === "new state") continue;
      var slug = STAMP_MAP[tags[i].toLowerCase()];
      if (slug) return { slug: slug, label: tags[i] };
    }
    if (entry.kind === "memories" && record.entry_type === "course_played") return { slug: "course-played", label: "Course Stamp" };
    if (entry.kind === "rounds") return { slug: "round-played", label: "Round Played" };
    if (entry.kind === "achievements") return { slug: "achievement", label: "Achievement" };
    if (entry.kind === "tournaments") return { slug: "tournament", label: "Tournament" };
    return { slug: "memory", label: "Memory" };
  }

  function stampsForEntry(entry) {
    if (entry && Array.isArray(entry.previewStamps) && entry.previewStamps.length) {
      return entry.previewStamps;
    }
    var saved = profileState.publicPassport && Array.isArray(profileState.publicPassport.stamps)
      ? profileState.publicPassport.stamps.filter(function (stamp) {
          return stamp.post_id === entry.record.id && stamp.is_visible !== false;
        })
      : [];
    if (saved.length) return saved;
    var fallback = stampForEntry(entry);
    return [{
      stamp_type: "passport",
      label: fallback.label,
      slug: fallback.slug,
      x_percent: 80,
      y_percent: 18,
      scale: 1,
      rotation: -8
    }];
  }

  function earnedDesign(postId, label) {
    return / passport stamp$|^course stamp$|^new state$/i.test(label) && window.StateStamps.codeFor(postId);
  }

  function stampLayerHtml(entry, canEdit) {
    return '<div class="post-stamp-layer">' + stampsForEntry(entry).map(function (stamp, index) {
      var slug = stamp.slug || STAMP_MAP[String(stamp.label).toLowerCase()] || (stamp.stamp_type === "achievement" ? "achievement" : "course-played");
      var earned = earnedDesign(entry.record.id, stamp.label);
      var coin = Boolean(earned);
      var art = coin ? window.StateArt.image(earned) : "/assets/stamps/" + slug + ".svg?v=2";
      var style = "left:" + Number(stamp.x_percent || 0) + "%;top:" + Number(stamp.y_percent || 0) +
        "%;--stamp-scale:" + Number(stamp.scale || 1) + ";--stamp-rotation:" +
        Number(stamp.rotation || 0) + "deg";
      return '<button class="memory-post-stamp' + (canEdit ? " is-draggable" : "") +
        '" type="button"' + (canEdit ? '' : ' disabled') + ' style="' + style + '" data-stamp-index="' + index +
        '" data-post-id="' + escapeHtml(entry.record.id) + '" aria-label="' +
        escapeHtml((canEdit ? "Move " : "") + (coin ? window.StateArt.names[earned] : stamp.label) + " stamp") + '">' +
        '<img src="' + escapeHtml(art) + '" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' +
        '<span class="' + (!coin && /^[A-Z]{2}( passport stamp)?$/.test(stamp.label) ? "stamp-state" : "") + '">' +
        escapeHtml(stamp.label.replace(/ passport stamp$/, "")) + '</span></button>';
    }).join("") + '</div>';
  }

  function photoImageAttributes(photo) {
    var width = Number(photo && photo.width);
    var height = Number(photo && photo.height);
    var dimensions = width > 0 && height > 0
      ? ' width="' + Math.round(width) + '" height="' + Math.round(height) + '"'
      : "";
    return dimensions + ' loading="lazy" decoding="async"';
  }

  function entryDetailChips(entry) {
    var record = entry.record;
    var chips = [];
    if (entry.kind === "rounds") {
      if (record.score) chips.push(escapeHtml("Score: " + record.score));
      if (record.holes) chips.push(escapeHtml(record.holes + " holes"));
      if (record.tees) chips.push(escapeHtml(record.tees));
    } else if (entry.kind === "memories" && record.round) {
      if (record.round.score) chips.push(escapeHtml("Score: " + record.round.score));
      if (record.round.holes) chips.push(escapeHtml(record.round.holes + " holes"));
      if (record.round.tees) chips.push(escapeHtml(record.round.tees));
    } else if (entry.kind === "memories" && record.tournament) {
      if (record.tournament.division) chips.push(escapeHtml(record.tournament.division));
      if (record.tournament.finish) chips.push(escapeHtml("Finish: " + record.tournament.finish));
    } else if (entry.kind === "achievements") {
      if (record.achievement_type) chips.push(escapeHtml(record.achievement_type));
      if (record.value) chips.push(escapeHtml(record.value));
    } else if (entry.kind === "tournaments") {
      if (record.division) chips.push(escapeHtml(record.division));
      if (record.finish) chips.push(escapeHtml("Finish: " + record.finish));
    }
    return chips;
  }

  function renderMemoryPost(entry, golfer, canEdit) {
    var record = entry.record;
    var course = entry.course || {};
    var entryPhotos = photosForEntry(entry);
    var heroPhoto = entryPhotos[0] || null;
    var extraPhotos = entryPhotos.slice(1);
    var chips = entryDetailChips(entry);
    var tags = Array.isArray(record.tags) ? uniqueStrings(record.tags).filter(function (tag) {
      return tag.toLowerCase() !== "new state";
    }) : [];
    var golferInitial = golfer && golfer.display_name ? golfer.display_name.charAt(0).toUpperCase() : "G";
    var golferName = golfer && golfer.display_name ? escapeHtml(golfer.display_name) : "";
    var courseName = course.name || "";
    var sc = stateCode(course) || "";
    var entryDate = readableDate(entry.date);
    var previous = !heroPhoto && !course.photo_url && record.id !== "finished-preview" ? otherVisit(course) : null;
    var courseImage = course.photo_url || previous?.url;
    var metaParts = [courseName, sc, entryDate].filter(Boolean).map(escapeHtml).join(" \xb7 ");

    // Hero area
    var heroHtml;
    var addPhotoAttr = canEdit && editableKind(entry.kind)
      ? ' data-add-photo="' + escapeHtml(entry.kind + ":" + record.id) + '"' : "";
    var heroFallback = '<div class="post-hero-placeholder">' +
      '<span class="hero-state-code">' + escapeHtml(sc || "⛳") + '</span>' +
      '<span class="hero-course-name">' + escapeHtml(courseName) + '</span>' +
      '</div>';
    if (heroPhoto && heroPhoto.signed_url) {
      heroHtml = '<div class="post-hero">' +
        heroFallback +
        '<img src="' + escapeHtml(heroPhoto.signed_url) + '" alt="' + escapeHtml(heroPhoto.caption || courseName) + '"' + photoImageAttributes(heroPhoto) + '>' +
        (canEdit ? '<button class="post-hero-btn" type="button" data-edit-photo="' + escapeHtml(heroPhoto.id) + '">Edit Photo</button>' : '') +
        stampLayerHtml(entry, canEdit) +
        '</div>';
    } else if (courseImage) {
      heroHtml = '<div class="post-hero">' +
        heroFallback +
        '<img src="' + escapeHtml(courseImage) + '" alt="' + escapeHtml(courseName) + '" loading="lazy" decoding="async">' +
        (addPhotoAttr ? '<button class="post-hero-btn post-hero-add"' + addPhotoAttr + ' type="button">+ Add Your Photo</button>' : '') +
        stampLayerHtml(entry, canEdit) +
        '</div>';
    } else {
      heroHtml = '<div class="post-hero"' + (course.id && !window.JGP_SAMPLE && record.id !== "finished-preview"
          ? ' data-course-photo="' + escapeHtml(record.id) + '" data-course="' + escapeHtml(course.id) + '"' : '') + '>' +
        heroFallback +
        (addPhotoAttr ? '<button class="post-hero-btn post-hero-add"' + addPhotoAttr + ' type="button">+ Add Photo</button>' : '') +
        stampLayerHtml(entry, canEdit) +
        '</div>';
    }

    var extraPhotosHtml = extraPhotos.length
      ? '<div class="post-photo-strip">' + extraPhotos.map(function (photo) {
          if (!photo.signed_url) return "";
          return '<figure>' +
            '<img src="' + escapeHtml(photo.signed_url) + '" alt="' + escapeHtml(photo.caption || "") + '"' + photoImageAttributes(photo) + '>' +
            (canEdit ? '<button class="post-strip-edit" type="button" data-edit-photo="' + escapeHtml(photo.id) + '">Edit</button>' : '') +
            (canEdit ? '<button class="post-strip-cover" type="button" data-move-photo="' + escapeHtml(photo.id) + '">Make Cover</button>' : '') +
            (photo.caption ? '<figcaption>' + escapeHtml(photo.caption) + '</figcaption>' : '') +
            '</figure>';
        }).filter(Boolean).join("") + '</div>'
      : "";

    return '<article class="memory-post" id="post-' + escapeHtml(record.id) + '">' +
      '<header class="post-header">' +
        '<div class="post-avatar">' + escapeHtml(golferInitial) + '</div>' +
        '<div class="post-meta">' +
          '<strong>' + golferName + '</strong>' +
          '<span>' + metaParts + '</span>' +
        '</div>' +
      '</header>' +
      heroHtml +
      (!heroPhoto && courseImage ? courseCredit(course) : "") +
      (previous ? '<div class="photo-credit">Another visit' +
        (previous.date ? " · " + escapeHtml(readableDate(previous.date)) : "") + '</div>' : "") +
      '<div class="post-body">' +
        '<h4>' + escapeHtml(entry.title) + '</h4>' +
        window.StateStamps.forPost(record.id) +
        (entry.story ? '<p>' + escapeHtml(entry.story) + '</p>' : '') +
        (record.lesson ? '<a class="story-link" href="#post-' + escapeHtml(record.lesson) + '">View the lesson →</a>' : '') +
        (record.roundLink ? '<a class="story-link" href="#post-' + escapeHtml(record.roundLink) + '">Where I used it →</a>' : '') +
        (chips.length ? '<div class="post-facts">' + chips.map(function (c) { return '<span>' + c + '</span>'; }).join("") + '</div>' : '') +
        (tags.length ? '<div class="post-tags">' + tags.map(function (t) { return '<span>' + escapeHtml(t) + '</span>'; }).join("") + '</div>' : '') +
      '</div>' +
      extraPhotosHtml +
      (canEdit && editableKind(entry.kind)
        ? '<footer class="post-footer"><span class="post-status">' + escapeHtml(record.publication_status === "shared" ? "Shared" : "Draft") + '</span><button class="post-edit-btn" type="button" data-edit-entry="' + escapeHtml(entry.kind + ":" + record.id) + '">Edit Post</button><button class="post-edit-btn" type="button" data-publish-post="' + escapeHtml(record.id) + '" data-publish-action="' + (record.publication_status === "shared" ? "unpublish" : "publish") + '">' + (record.publication_status === "shared" ? "Unpublish" : "Publish") + '</button><button class="post-delete-btn" type="button" data-delete-entry="' + escapeHtml(entry.kind + ":" + record.id) + '">Delete</button></footer>'
        : '') +
      '</article>';
  }

  function renderSelectedCoursePanel(courses, data, golfer) {
    var panel = document.getElementById("course-story-panel");
    if (!panel) return;
    if (!profileState.selectedState && !profileState.selectedCourseKey) {
      panel.innerHTML = [
        '<div class="selected-course-heading">',
        "<span>ALL</span>",
        "<div>",
        '<p class="eyebrow">Full passport</p>',
        "<h3>All courses and memories</h3>",
        "<p>Choose a state or course to narrow the scrapbook.</p>",
        "</div>",
        "</div>"
      ].join("");
      return;
    }
    if (profileState.selectedState && !profileState.selectedCourseKey) {
      var filteredCourses = courses.filter(function (item) {
        return normalizeStateCode(item.state) === profileState.selectedState;
      });
      var stateEntries = filteredCourses.reduce(function (acc, c) {
        return acc.concat(courseEntries(c, data));
      }, []);
      panel.innerHTML = [
        '<div class="selected-course-heading">',
        '<span>' + escapeHtml(profileState.selectedState) + '</span>',
        '<div>',
        '<p class="eyebrow">State selected</p>',
        '<h3>' + escapeHtml(profileState.selectedState) + ' — ' + filteredCourses.length + ' course' + (filteredCourses.length === 1 ? "" : "s") + '</h3>',
        '</div>',
        '</div>',
        stateEntries.length
          ? '<p>' + stateEntries.length + ' scrapbook ' + (stateEntries.length === 1 ? "post" : "posts") +
  ' · <a href="#posts">Open scrapbook →</a></p>'
          : '<p class="empty-state">No entries yet for ' + escapeHtml(profileState.selectedState) + ' courses.</p>'
      ].join("");
      return;
    }
    var course = courses.find(function (item) {
      return courseKey(item) === profileState.selectedCourseKey;
    }) || null;
    if (!course) {
      panel.innerHTML = "";
      return;
    }
    var entries = courseEntries(course, data);
    panel.innerHTML = [
      '<div class="selected-course-heading">',
      '<span>' + escapeHtml(stateCode(course)) + '</span>',
      '<div>',
      '<p class="eyebrow">Selected course</p>',
      '<h3>' + escapeHtml(course.name) + '</h3>',
      '<p>' + escapeHtml(coursePlace(course) || "Course location pending") + '</p>',
      '</div>',
      '</div>',
      entries.length
        ? '<div class="course-date-links">' + entries.map(function (entry) {
            return '<a href="#post-' + escapeHtml(entry.record.id) + '">' +
              escapeHtml(readableDate(entry.date) || "Undated") + ' · ' + escapeHtml(entry.title) + '</a>';
          }).join("") + '</div>'
        : '<p class="empty-state">No public story is attached to this course yet. ' + escapeHtml(golferFirstName(golfer)) + "'s private notes can be approved when they are ready.</p>"
    ].join("");
  }

  function renderCourseNavigation() {
    var data = profileState.publicPassport;
    if (!data) return;
    var courses = collectCourses(data);
    renderCourseCards(courses, data.golfer || {});
    renderSelectedCoursePanel(courses, data, data.golfer || {});
    renderPostFeed(data.memories || [], data.golfer || {});
    window.Journal.filter(profileState);
  }

  function updatePassportFilterUrl() {
    var url = new URL(window.location.href);
    if (profileState.selectedState) url.searchParams.set("state", profileState.selectedState);
    else url.searchParams.delete("state");
    if (profileState.selectedCourseKey) url.searchParams.set("course", profileState.selectedCourseKey);
    else url.searchParams.delete("course");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function selectCourseFromMapFrame() {
    var frame = document.querySelector(".profile-map-frame");
    if (!frame || !frame.contentDocument || !profileState.publicPassport) return;
    var selected = frame.contentDocument.querySelector(".course.is-selected");
    if (!selected) return;
    var name = selected.querySelector("strong") ? selected.querySelector("strong").textContent.trim() : "";
    var state = selected.querySelector(".badge") ? selected.querySelector(".badge").textContent.trim() : "";
    var courses = collectCourses(profileState.publicPassport);
    var match = courses.find(function (course) {
      return comparable(course.name) === comparable(name) &&
        (!state || normalizeStateCode(course.state) === normalizeStateCode(state));
    });
    if (!match) return;
    profileState.selectedState = normalizeStateCode(match.state);
    profileState.selectedCourseKey = courseKey(match);
    renderCourseNavigation();
  }

  function bindMapFrameBridge() {
    var frame = document.querySelector(".profile-map-frame");
    if (!frame) return;
    function attach() {
      try {
        var doc = frame.contentDocument;
        if (!doc || !doc.documentElement || doc.documentElement.dataset.jgpBridgeBound === "true") return;
        doc.documentElement.dataset.jgpBridgeBound = "true";
        if (profileState.publicPassport && frame.contentWindow) {
          frame.contentWindow.postMessage({
            source: "jgp-passport-data",
            courses: collectCourses(profileState.publicPassport)
          }, window.location.origin);
        }
        doc.addEventListener("click", function (event) {
          if (event.target && event.target.closest && event.target.closest("[data-state]")) return;
          window.setTimeout(selectCourseFromMapFrame, 80);
        });
      } catch (error) {
        // The iframe is same-origin on this site; if that changes, postMessage remains the fallback.
      }
    }
    frame.addEventListener("load", attach);
    attach();
  }

  function renderMemories(memories, golfer) {
    var timeline = document.querySelector(".timeline");
    if (!timeline) return;

    if (!memories.length) {
      timeline.innerHTML = emptyCard("Approved memories will appear here after " + golferFirstName(golfer) + " saves the first public story.");
      return;
    }

    timeline.innerHTML = memories.map(function (memory) {
      var label = memory.entry_type === "course_played" ? "Passport stamp" : "Memory";
      return [
        "<article>",
        '<span class="timeline-date">' + escapeHtml(label) + "</span>",
        "<h3>" + escapeHtml(memory.title) + "</h3>",
        "<p>" + escapeHtml(memory.story || "") + "</p>",
        "</article>"
      ].join("");
    }).join("");
  }

  function renderAchievements(achievements, golfer, courses) {
    var grid = document.querySelector(".achievement-grid");
    if (!grid) return;

    if (!achievements.length) {
      if (courses && courses.length) {
        var states = uniqueBy(courses, function (course) {
          return course.state;
        });
        var pinned = courses.filter(function (course) {
          return Number.isFinite(Number(course.latitude)) && Number.isFinite(Number(course.longitude));
        });
        grid.innerHTML = [
          '<article><span>' + escapeHtml(String(states.length)) + '</span><strong>Regions played</strong><p>' +
            escapeHtml(states.map(function (course) { return course.state; }).filter(Boolean).join(", ")) +
            ' are stamped on the map.</p></article>',
          '<article><span>' + escapeHtml(String(courses.length)) + '</span><strong>Courses played</strong><p>Current approved course log total.</p></article>',
          '<article><span>' + escapeHtml(String(pinned.length)) + '</span><strong>Mapped pins</strong><p>Verified course locations are ready for the map.</p></article>'
        ].join("");
        return;
      }
      grid.innerHTML = emptyCard("Milestones, personal bests, and firsts will appear here once approved.");
      return;
    }

    grid.innerHTML = achievements.map(function (achievement) {
      var badge = String(achievement.value || achievement.achievement_type || "A").slice(0, 2).toUpperCase();
      return [
        '<article' + (achievement.post_id ? ' data-post-link="' + escapeHtml(achievement.post_id) + '"' : "") + ">",
        '<img class="milestone-art" width="90" height="90" loading="lazy" alt="' + escapeHtml(badge) +
          '" src="/assets/stamps/' + (STAMP_MAP[String(achievement.title).toLowerCase()] || "achievement") + '.svg">',
        "<strong>" + escapeHtml(achievement.title) + "</strong>",
        "<p>" + escapeHtml(achievement.story || achievement.value || "") + "</p>",
        achievement.post_id ? '<a href="#post-' + escapeHtml(achievement.post_id) + '">View memory</a>' : "",
        "</article>"
      ].join("");
    }).join("");
  }

  function renderTournaments(tournaments, golfer) {
    var list = document.querySelector(".tournament-list");
    if (!list) return;

    if (!tournaments.length) {
      list.innerHTML = emptyCard("Tournament history is ready when " + golferFirstName(golfer) + " has an approved result to share.");
      return;
    }

    list.innerHTML = tournaments.map(function (tournament) {
      var details = [tournament.division, tournament.score, tournament.story].filter(Boolean).join(" - ");
      return [
        "<article>",
        "<div>",
        "<h3>" + escapeHtml(tournament.event_name) + "</h3>",
        "<p>" + escapeHtml(details || "Tournament result saved to this passport.") + "</p>",
        "</div>",
        '<div class="result">' + escapeHtml(tournament.finish || "Saved") + "</div>",
        "</article>"
      ].join("");
    }).join("");
  }

  function renderPostFeed(posts, golfer) {
    var feed = document.getElementById("scrapbook-feed");
    if (!feed) return;
    var filtered = posts.filter(function (post) {
      var course = post.courses || {};
      if (profileState.selectedCourseKey && courseKey(course) !== profileState.selectedCourseKey) return false;
      if (profileState.selectedState && normalizeStateCode(course.state) !== profileState.selectedState) return false;
      return true;
    });
    if (!filtered.length) {
      feed.innerHTML = emptyCard(profileState.selectedState || profileState.selectedCourseKey ?
        "No matching memories yet." : canEditCurrentGolfer() ? "Tap + Add memory to save your first golf story." :
          "Shared golf memories will appear here after review.");
      return;
    }
    feed.innerHTML = filtered.map(function (record) {
      return renderMemoryPost({
        kind: "memories",
        record: record,
        course: record.courses || {},
        title: record.title || "Golf memory",
        story: record.story || "",
        date: record.played_on || record.published_at || ""
      }, golfer, canEditCurrentGolfer());
    }).join("");
  }

  function renderGolfResume(data) {
    var host = document.getElementById("golf-resume-content");
    if (!host) return;
    var posts = data.memories || [];
    var courses = collectCourses(data);
    var states = uniqueStrings(courses.map(function (course) { return normalizeStateCode(course.state); }).filter(Boolean));
    var years = uniqueStrings(posts.map(function (post) {
      return post.played_on ? String(post.played_on).slice(0, 4) : "";
    }).filter(Boolean)).sort();
    var scores = posts.filter(function (post) { return post.round && Number.isFinite(Number(post.round.score)); })
      .sort(function (a, b) { return String(a.played_on || "").localeCompare(String(b.played_on || "")); });
    var tournaments = posts.filter(function (post) { return Boolean(post.tournament); });
    var achievements = data.achievements || [];
    var goals = data.goals || [];
    host.innerHTML = '<div class="resume-stat-grid"><div><strong>' + (years.length || "—") +
      '</strong><span>Years active</span></div><div><strong>' + courses.length +
      '</strong><span>Courses</span></div><div><strong>' + states.length +
      '</strong><span>States</span></div><div><strong>' + tournaments.length +
      '</strong><span>Tournaments</span></div></div>' +
      (scores.length ? '<div class="resume-section"><h3>Scoring progression</h3><ol>' + scores.map(function (post) {
        return '<li><a href="#post-' + escapeHtml(post.id) + '">' + escapeHtml(post.played_on || "Round") +
          ' — ' + escapeHtml(String(post.round.score)) + '</a></li>';
      }).join("") + '</ol></div>' : "") +
      (achievements.length ? '<div class="resume-section"><h3>Achievements</h3><ul>' + achievements.map(function (item) {
        return '<li>' + (item.post_id ? '<a href="#post-' + escapeHtml(item.post_id) + '">' : "") +
          escapeHtml(item.title) + (item.post_id ? '</a>' : "") + '</li>';
      }).join("") + '</ul></div>' : "") +
      (goals.length ? '<div class="resume-section"><h3>Current goals</h3><ul>' + goals.map(function (goal) {
        return '<li><strong>' + escapeHtml(goal.title) + '</strong>' +
          (goal.progress_label ? ' — ' + escapeHtml(goal.progress_label) : "") + '</li>';
      }).join("") + '</ul></div>' : "");
  }

  function renderPhotos(photos, golfer) {
    var grid = document.querySelector("#photos .memory-grid");
    if (!grid) return;
    photos = (photos || []).filter(function (photo) {
      return !isProfilePhoto(photo);
    });

    if (!photos.length) {
      grid.innerHTML = emptyCard("Approved photos and captions will collect here as the scrapbook grows.");
      return;
    }

    grid.innerHTML = photos.map(function (photo) {
      var caption = photo.caption || "Passport photo";
      var editButton = canEditCurrentGolfer()
        ? '<button class="course-entry-edit photo-edit-action" type="button" data-edit-photo="' +
          escapeHtml(photo.id) + '">Edit Photo</button>'
        : "";
      return [
        "<article>",
        photo.signed_url
          ? '<img src="' + escapeHtml(photo.signed_url) + '" alt="' + escapeHtml(caption) + '"' + photoImageAttributes(photo) + '>'
          : '<div class="memory-placeholder">Photo</div>',
        "<div>",
        "<h3>" + escapeHtml(caption) + "</h3>",
        "<p>Saved to " + escapeHtml(golferFirstName(golfer)) + "'s Junior Golf Passport.</p>",
        editButton,
        "</div>",
        "</article>"
      ].join("");
    }).join("");
  }

  function renderGolferProfile(golfer) {
    if (!golfer) return;
    var name = document.querySelector(".profile-summary h1");
    var eyebrow = document.querySelector(".profile-summary .eyebrow");
    var meta = document.querySelector(".profile-meta");
    var location = document.querySelector(".profile-location");
    var bio = document.querySelector(".profile-summary .profile-bio");
    var photo = document.querySelector(".profile-photo");
    var profilePhoto = profilePhotoFromData(profileState.publicPassport);

    if (name && golfer.display_name) name.textContent = golfer.display_name;
    if (eyebrow && golfer.display_name) eyebrow.textContent = golfer.display_name + "'s Junior Golf Passport";
    if (meta && golfer.headline) meta.textContent = golfer.headline;
    if (location) {
      location.textContent = golfer.home_state || "";
      location.hidden = !golfer.home_state;
    }
    if (bio && golfer.bio) bio.textContent = golfer.bio;
    setProfilePhotoElement(photo, golfer, profilePhoto);
    setProfilePhotoElement(profileUi.photoModalImage, golfer, profilePhoto);
    if (meta && !golfer.headline) meta.textContent = "";
    if (profileUi.photoButton && golfer.display_name) {
      profileUi.photoButton.setAttribute("aria-label", "View " + golfer.display_name + " profile");
    }
    if (profileUi.photoModalName) profileUi.photoModalName.textContent = golfer.display_name || "Junior golfer";
    if (profileUi.photoModalMeta) profileUi.photoModalMeta.textContent = golfer.headline || "Courses played, memories made, milestones earned.";
    if (profileUi.photoModalBio) {
      profileUi.photoModalBio.textContent = golfer.bio ||
        "This Junior Golf Passport collects courses, memories, photos, achievements, tournaments, and goals.";
    }
    if (golfer.display_name) {
      document.title = golfer.display_name + " | Junior Golf Passport";
    }
  }

  function renderGoals(goals, golfer) {
    var list = document.querySelector(".goal-list");
    if (!list) return;

    if (!goals.length) {
      list.innerHTML = emptyCard("Goals will appear here when " + golferFirstName(golfer) + " approves the next target.");
      return;
    }

    list.innerHTML = goals.map(function (goal) {
      return [
        "<article>",
        "<strong>" + escapeHtml(goal.title) + "</strong>",
        "<span>" + escapeHtml(goal.progress_label || goal.description || goal.status || "Active") + "</span>",
        goal.description && goal.progress_label ? "<p>" + escapeHtml(goal.description) + "</p>" : "",
        "</article>"
      ].join("");
    }).join("");
  }

  function renderStats(data) {
    var stats = document.querySelector(".profile-stats");
    if (!stats) return;

    var courses = collectCourses(data);
    var states = uniqueBy(courses, function (course) {
      return course.state;
    });
    var memories = data.memories || [];
    var photos = data.photos || [];

    stats.innerHTML = [
      "<div><strong>" + courses.length + "</strong><span>Courses played</span></div>",
      "<div><strong>" + states.length + "</strong><span>Regions stamped</span></div>",
      "<div><strong>" + courses.filter(function (course) {
        return Number.isFinite(Number(course.latitude)) && Number.isFinite(Number(course.longitude));
      }).length + "</strong><span>Mapped pins</span></div>",
      "<div><strong>" + memories.length + "</strong><span>Saved memories</span></div>"
    ].join("");
  }

  function renderMapNotes(courses, golfer) {
    var notes = document.querySelector(".map-notes");
    if (!notes) return;

    if (!courses.length) {
      notes.innerHTML = [
        "<article>",
        "<strong>Map waiting for first stamp</strong>",
        "<span>No public courses yet</span>",
        "<p>Once " + escapeHtml(golferFirstName(golfer)) + " approves a course-backed entry, it can appear on this passport.</p>",
        "</article>"
      ].join("");
      return;
    }

    var byState = courses.reduce(function (result, course) {
      var key = course.state || "Unlisted";
      result[key] = result[key] || [];
      result[key].push(course);
      return result;
    }, {});

    notes.innerHTML = Object.keys(byState).sort().slice(0, 6).map(function (state) {
      var stateCourses = byState[state];
      return [
        "<article>",
        "<strong>" + escapeHtml(state) + "</strong>",
        "<span>" + stateCourses.length + " course" + (stateCourses.length === 1 ? "" : "s") + "</span>",
        "<p>" + escapeHtml(stateCourses.map(function (course) {
          return course.name;
        }).join(", ")) + "</p>",
        "</article>"
      ].join("");
    }).join("");
  }

  function currentPassportSlug() {
    var explicitSlug = document.body.getAttribute("data-golfer-slug");
    if (explicitSlug) return explicitSlug;

    var params = new URLSearchParams(window.location.search);
    return params.get("golfer") || params.get("slug") ||
      (profileState.publicPassport && profileState.publicPassport.golfer
        ? profileState.publicPassport.golfer.slug
        : "") || "";
  }

  function currentGolferRow() {
    var slug = currentPassportSlug();
    var rows = profileState.me && Array.isArray(profileState.me.golfers) ? profileState.me.golfers : [];
    return rows.find(function (row) {
      return row.golfers && row.golfers.slug === slug;
    });
  }

  function canEditCurrentGolfer() {
    if (visitorMode || !profileState.me || !profileState.me.profile) return false;
    if (profileState.me.profile.role === "admin") return Boolean(profileState.editableGolfer);
    var row = currentGolferRow();
    return Boolean(row && ["owner","editor"].includes(row.member_role));
  }

  function renderEditControls() {
    var canEdit = canEditCurrentGolfer();
    var signedIn = Boolean(profileState.session && profileState.me);
    setHidden(quick.open, !canEdit);
    if (quick.signIn) {
      setHidden(quick.signIn, true);
      quick.signIn.href = "/account/?return=" + encodeURIComponent(
        window.location.pathname + window.location.search
      );
    }
    var editBar = document.getElementById("edit-mode-bar");
    if (editBar) setHidden(editBar, !canEdit);
    var navSignIn = document.getElementById("nav-sign-in-link");
    if (navSignIn) setHidden(navSignIn, signedIn);
    setHidden(profileUi.editOpen, !canEdit);
    setHidden(profileUi.accountLink, !canEdit);
    setHidden(profileUi.signOut, !canEdit);
    setHidden(profileUi.ownerForm, !canEdit);
    if (shareButton && canEdit && profileState.editableGolfer) {
      shareButton.textContent = profileState.editableGolfer.passport_mode === "public"
        ? "Share Page"
        : "Create Share Link";
    }
    if (profileUi.photoButton) {
      profileUi.photoButton.classList.toggle("is-editable", canEdit);
      profileUi.photoButton.setAttribute("title", canEdit ? "Open profile controls" : "View golfer profile");
    }
    renderCourseNavigation();
  }

  function canonicalPassportUrl(golfer) {
    var slug = String(golfer && golfer.slug || currentPassportSlug() || "").trim();
    if (!slug) return window.location.origin + window.location.pathname;
    return slug.toLowerCase() === "kara"
      ? window.location.origin + "/Kara/"
      : window.location.origin + "/passport/?golfer=" + encodeURIComponent(slug);
  }

  function showShareFallback(url) {
    if (!shareStatus) return;
    shareStatus.textContent = "Share link ready: " + url;
  }

  async function shareCurrentPassport() {
    var golfer = profileState.publicPassport && profileState.publicPassport.golfer
      ? profileState.publicPassport.golfer
      : profileState.editableGolfer;
    if (!golfer) throw new Error("Wait for the passport to finish loading, then try again.");

    var canEdit = canEditCurrentGolfer();
    var isPublic = golfer.passport_mode === "public";
    if (!isPublic && !canEdit) {
      throw new Error("Only the passport owner can create a new private share link.");
    }

    var url = isPublic ? canonicalPassportUrl(golfer) : profileState.ownerShareUrl;
    if (!url) {
      var expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      var payload = await api("/passports/" + encodeURIComponent(golfer.id) + "/share-tokens", {
        method: "POST",
        body: {
          label: "Passport share link",
          expires_on: expires.toISOString().slice(0, 10)
        }
      });
      url = payload && payload.share ? payload.share.url : "";
      if (!url) throw new Error("The share link could not be created. Please try again.");
      profileState.ownerShareUrl = url;
      window.Journal.refreshLinks();
    }

    if (navigator.share && isPublic) {
      try {
        await navigator.share({
          title: document.title || "Junior Golf Passport",
          text: "View this Junior Golf Passport.",
          url: url
        });
        setText(shareStatus, "Share sheet opened.");
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        setText(
          shareStatus,
          isPublic ? "Passport link copied." : "Private 30-day share link copied."
        );
        return;
      } catch (error) {}
    }

    showShareFallback(url);
  }

  async function loadProfileAuth() {
    if (!config || !authClient) return loadPublicPassport();
    if (params.has("share")) {
      // A family link always uses its guest permissions, even in the owner's browser.
      loadPublicPassport();
      const result = await authClient.auth.getSession();
      if (result.data.session) window.Journal.enableSave(result.data.session);
      return;
    }
    const result = await authClient.auth.getSession();
    profileState.session = result.data.session;
    if (!profileState.session || visitorMode) return loadPublicPassport();
    const slug = currentPassportSlug();
    if (!slug) return loadPublicPassport();
    // Both endpoints check authorization independently. Avoid a network waterfall.
    const path = "/passports/" + encodeURIComponent(slug);
    const [me, passport] = await Promise.allSettled([
      api("/me"), api(path, { timeoutMs: PASSPORT_LOAD_TIMEOUT_MS })
    ]);
    if (me.status === "fulfilled") profileState.me = me.value;
    const row = currentGolferRow();
    profileState.editableGolfer = row && row.golfers ? row.golfers : null;
    if (canEditCurrentGolfer()) {
      publicApi("/features").then(function (features) {
        profileState.features = features;
        setHidden(quick.draftAi, !features.built_in_ai_configured || !profileState.me.profile.has_ai_access);
      }).catch(function () {});
      if (passport.status === "fulfilled" && passport.value.owner) {
        renderEditControls();
        return loadOwnerPassport(passport.value);
      }
      return loadOwnerPassport();
    }
    renderEditControls();
    if (passport.status === "fulfilled" && !passport.value.owner) return renderPublicPassport(passport.value);
    return loadPublicPassport();
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function coursePartsFromText(value) {
    var parts = String(value || "").split(",").map(function (part) {
      return part.trim();
    });
    return {
      name: parts[0] || String(value || "").trim(),
      city: parts[1] || "",
      state: parts[2] || ""
    };
  }

  function quickDraftSourceNote() {
    var context = [];
    if (quick.date && quick.date.value) context.push("Date: " + quick.date.value);
    if (quick.course && quick.course.value.trim()) context.push("Course: " + quick.course.value.trim());
    var note = quick.note ? quick.note.value.trim() : "";
    return context.concat(note ? ["Story note: " + note] : []).join("\n");
  }

  function freeAiPrompt(note) {
    return [
      "You are helping turn a junior golfer's rough golf note into a structured Junior Golf Passport entry.",
      "",
      "Return only valid JSON. Do not include markdown. Do not include comments.",
      "If you are unsure about a value, use null and add a question in the questions array.",
      "Do not invent scores, dates, exact course identities, or locations.",
      "",
      "Rough note:",
      '"""',
      note,
      '"""',
      "",
      "Return JSON with this shape:",
      "{",
      '  "entry_type": "course_played | round | achievement | tournament | memory",',
      '  "title": "short title",',
      '  "course": { "name": "course name or null", "city": "city or null", "state": "state or null", "country": "country or null" },',
      '  "story": "polished public-friendly story draft",',
      '  "tags": ["tag one", "tag two"],',
      '  "visibility": "private",',
      '  "course_lookup_query": "course name city state country for later map verification, or null",',
      '  "confidence": "high | medium | low",',
      '  "questions": ["question one if needed"]',
      "}"
    ].join("\n");
  }

  function showQuickPanel(panel) {
    document.querySelector(".quick-add-modal").scrollTop = 0;
    document.getElementById("quick-add-title").textContent = panel === "photo-edit" ? "Edit photos" :
      panel === "review" ? "Review your story" : "Add a memory";
    setHidden(quick.compose, panel !== "compose");
    setHidden(quick.reviewPanel, panel !== "review");
    setHidden(quick.photoEditPanel, panel !== "photo-edit");
  }

  function openQuickAdd() {
    if (!canEditCurrentGolfer()) return;
    if (quick.date && !quick.date.value) quick.date.value = todayIso();
    if (quick.reviewTitle) quick.reviewTitle.value = "";
    if (quick.reviewCaption) quick.reviewCaption.value = "";
    [quick.reviewScore, quick.reviewHoles, quick.reviewTees, quick.reviewEvent, quick.reviewDivision, quick.reviewFinish]
      .forEach(function (field) { if (field) field.value = ""; });
    profileState.courseCandidate = null;
    profileState.editingEntry = null;
    profileState.editingPhoto = null;
    profileState.baseReviewTags = [];
    profileState.reviewTags = [];
    document.getElementById("lesson-choice").checked = false;
    document.getElementById("round-fields").open = false;
    document.getElementById("note-label").textContent = "What do you want to remember?";
    quick.note.placeholder = "Who was there? What happened?";
    quick.reviewPublication.value = "draft";
    quick.editCompose.hidden = false;
    resetPendingQuickSave();
    setQuickSaveBusy(false);
    clearReviewPhotoPreview();
    renderRibbonSuggestions([]);
    setQuickStatus("");
    setHidden(quick.backdrop, false);
    showQuickPanel("compose");
    if (quick.note) quick.note.focus();
  }

  function closeQuickAdd() {
    setHidden(quick.backdrop, true);
    profileState.editingEntry = null;
    profileState.editingPhoto = null;
    profileState.addingPhotoToEntry = null;
    resetPendingQuickSave();
    setQuickSaveBusy(false);
    if (profileState.quickPhotoPreviewUrl) {
      URL.revokeObjectURL(profileState.quickPhotoPreviewUrl);
      profileState.quickPhotoPreviewUrl = "";
    }
    if (quick.photoPreview) {
      quick.photoPreview.style.backgroundImage = "";
      quick.photoPreview.classList.remove("has-image");
      setText(quick.photoPreview, "Add optional photos");
    }
    if (quick.photo) quick.photo.value = "";
    if (quick.reviewDate) quick.reviewDate.value = "";
    clearReviewPhotoPreview();
    if (quick.photoEditFile) quick.photoEditFile.value = "";
    setQuickStatus("");
    setPhotoEditStatus("");
  }

  function entryRecordTitle(kind, record, course) {
    if (!record) return course && course.name ? course.name + " memory" : "Golf memory";
    if (kind === "tournaments") return record.event_name || record.title || "Tournament result";
    return record.title || record.event_name || course && course.name || "Golf memory";
  }

  function entryRecordStory(kind, record) {
    if (!record) return "";
    return record.story || record.notes || record.value || record.finish || "";
  }

  function findPublicEntry(key) {
    var data = profileState.publicPassport;
    if (!data || !key) return null;
    var parts = key.split(":");
    var kind = parts[0];
    var id = parts.slice(1).join(":");
    var collection = data[kind] || [];
    var record = collection.find(function (item) {
      return item.id === id;
    });
    if (!record) return null;
    return { kind: kind, record: record, course: recordCourse(record) };
  }

  function findPublicPhoto(id) {
    var data = profileState.publicPassport;
    if (!data || !id) return null;
    return (data.photos || []).find(function (photo) {
      return photo.id === id;
    }) || null;
  }

  function preservedPhotoDetails(photo, overrides) {
    var linkedType = photo && photo.linked_type
      ? photo.linked_type
      : (photo && photo.post_id ? "memory" : null);
    var linkedId = photo && (photo.linked_id || photo.post_id) || null;
    var postId = photo && photo.post_id
      ? photo.post_id
      : (linkedType === "memory" ? linkedId : null);
    var displayOrder = Number(photo && photo.display_order);
    return Object.assign({
      caption: photo && photo.caption || "",
      linked_type: linkedType,
      linked_id: linkedId,
      post_id: postId,
      is_cover: Boolean(photo && photo.is_cover),
      display_order: Number.isFinite(displayOrder) ? displayOrder : 0,
      visibility: photo && photo.visibility || "public",
      is_approved: !photo || photo.is_approved !== false
    }, overrides || {});
  }

  function openEntryEdit(entryKey) {
    if (!canEditCurrentGolfer()) return;
    var entry = findPublicEntry(entryKey);
    if (!entry || !editableKind(entry.kind)) return;
    var course = entry.course || {};
    profileState.editingEntry = entry;
    profileState.courseCandidate = null;
    setHidden(quick.backdrop, false);
    showQuickPanel("review");
    if (quick.reviewCourse) quick.reviewCourse.value = course.name || "";
    if (quick.reviewCity) quick.reviewCity.value = course.city || "";
    if (quick.reviewState) quick.reviewState.value = course.state || "";
    if (quick.reviewTitle) quick.reviewTitle.value = entryRecordTitle(entry.kind, entry.record, course);
    if (quick.reviewStory) quick.reviewStory.value = entryRecordStory(entry.kind, entry.record);
    var existingPhotos = photosForEntry(entry);
    var existingPhoto = existingPhotos[0] || null;
    if (quick.reviewCaption) quick.reviewCaption.value = existingPhoto && existingPhoto.caption ? existingPhoto.caption : "";
    clearReviewPhotoPreview();
    showReviewPhotoPreview(existingPhoto);
    profileState.baseReviewTags = Array.isArray(entry.record.tags) ? entry.record.tags : [];
    profileState.reviewTags = [];
    quick.editCompose.hidden = true;
    document.getElementById("lesson-choice").checked = profileState.baseReviewTags.includes("Practice lesson");
    renderRibbonSuggestions(inferredRibbonTags({ tags: profileState.baseReviewTags }, course, entryRecordStory(entry.kind, entry.record)));
    var entryDate = entry.record.played_on || entry.record.achieved_on || "";
    if (quick.reviewDate) quick.reviewDate.value = entryDate ? entryDate.slice(0, 10) : "";
    if (quick.reviewPublication) quick.reviewPublication.value = entry.record.publication_status === "shared" ? "shared" : "draft";
    var linkedRound = entry.record.round || (entry.kind === "rounds" ? entry.record : null);
    var linkedTournament = entry.record.tournament || (entry.kind === "tournaments" ? entry.record : null);
    if (quick.reviewScore) quick.reviewScore.value = linkedRound && linkedRound.score != null ? linkedRound.score : "";
    if (quick.reviewHoles) quick.reviewHoles.value = linkedRound && linkedRound.holes != null ? linkedRound.holes : "";
    if (quick.reviewTees) quick.reviewTees.value = linkedRound && linkedRound.tees ? linkedRound.tees : "";
    if (quick.reviewEvent) quick.reviewEvent.value = linkedTournament && linkedTournament.event_name ? linkedTournament.event_name : "";
    if (quick.reviewDivision) quick.reviewDivision.value = linkedTournament && linkedTournament.division ? linkedTournament.division : "";
    if (quick.reviewFinish) quick.reviewFinish.value = linkedTournament && linkedTournament.finish ? linkedTournament.finish : "";
    document.getElementById("round-fields").open = Boolean(linkedRound);
    setQuickSaveBusy(false);
    renderFinishedPreview();
    setQuickStatus("Editing this post. Material changes are saved as a draft until you publish.");
  }

  async function deleteEntry(entryKey) {
    if (!canEditCurrentGolfer()) return;
    var entry = findPublicEntry(entryKey);
    if (!entry || !editableKind(entry.kind)) return;
    var label = entry.title || (entry.course && entry.course.name) || "this entry";
    if (!confirm('Delete "' + label + '"? This cannot be undone.')) return;
    try {
      await api(entry.kind === "memories" ? "/posts/" + entry.record.id : "/entries/" + entry.kind + "/" + entry.record.id, {
        method: "DELETE",
        body: entry.kind === "memories" ? { confirm: true } : undefined
      });
      await loadOwnerPassport();
    } catch (e) {
      alert("Could not delete entry: " + (e && e.message ? e.message : "unknown error"));
    }
  }

  async function changePostPublication(postId, action) {
    if (!canEditCurrentGolfer()) return;
    try {
      await api("/posts/" + postId + "/" + action, { method: "POST" });
      await loadOwnerPassport();
    } catch (error) {
      alert("Could not " + action + " post: " + error.message);
    }
  }

  async function makePhotoCover(photoId) {
    if (!canEditCurrentGolfer()) return;
    var photo = findPublicPhoto(photoId);
    if (!photo || !photo.post_id) return;
    var photos = (profileState.publicPassport.photos || []).filter(function (item) {
      return item.post_id === photo.post_id;
    }).sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); });
    var reordered = [photo].concat(photos.filter(function (item) { return item.id !== photoId; }));
    await api("/posts/" + photo.post_id + "/unpublish", { method: "POST" });
    await Promise.all(reordered.map(function (item, index) {
      return api("/entries/photos/" + item.id, {
        method: "PATCH",
        body: {
          caption: item.caption || "",
          linked_type: "memory",
          linked_id: photo.post_id,
          post_id: photo.post_id,
          is_cover: index === 0,
          display_order: index
        }
      });
    }));
    await loadOwnerPassport();
  }

  function openPhotoEdit(photoId) {
    if (!canEditCurrentGolfer()) return;
    var photo = findPublicPhoto(photoId);
    if (!photo) return;
    profileState.editingPhoto = photo;
    setHidden(quick.backdrop, false);
    showQuickPanel("photo-edit");
    if (quick.photoEditCaption) quick.photoEditCaption.value = photo.caption || "";
    if (quick.photoEditFile) quick.photoEditFile.value = "";
    if (quick.photoEditHeading) quick.photoEditHeading.textContent = "Edit scrapbook photo.";
    if (quick.photoEditLabel) quick.photoEditLabel.textContent = "Replace photo";
    if (quick.photoEditHint) quick.photoEditHint.textContent = "Choose a new photo only if this one should change";
    setHidden(quick.photoEditDelete, false);
    setPhotoEditStatus("Editing a saved scrapbook photo.");
  }

  function openAddEntryPhoto(entryKey) {
    if (!canEditCurrentGolfer()) return;
    var entry = findPublicEntry(entryKey);
    if (!entry || !editableKind(entry.kind)) return;
    profileState.addingPhotoToEntry = entry;
    profileState.editingPhoto = null;
    setHidden(quick.backdrop, false);
    showQuickPanel("photo-edit");
    if (quick.photoEditCaption) quick.photoEditCaption.value = "";
    if (quick.photoEditFile) quick.photoEditFile.value = "";
    if (quick.photoEditHeading) quick.photoEditHeading.textContent = "Add a photo to this memory.";
    if (quick.photoEditLabel) quick.photoEditLabel.textContent = "Photo";
    if (quick.photoEditHint) quick.photoEditHint.textContent = "Choose a photo to attach to this entry";
    setHidden(quick.photoEditDelete, true);
    setPhotoEditStatus("Adding a photo to an existing memory.");
  }

  async function replaceEditedPhoto(photo, details) {
    if (photo.post_id) await api("/posts/" + photo.post_id + "/unpublish", { method: "POST" });
    var file = quick.photoEditFile && quick.photoEditFile.files ? quick.photoEditFile.files[0] : null;
    if (!file) return false;
    setPhotoEditStatus("Resizing replacement photo...");
    var uploadFile = await cappedImageFile(file);
    var path = [
      profileState.editableGolfer.id,
      Date.now() + "-" + Math.random().toString(16).slice(2) + "-" + safeFileName(uploadFile.name)
    ].join("/");
    setPhotoEditStatus("Uploading replacement photo...");
    var upload = await authClient.storage
      .from("passport-photos")
      .upload(path, uploadFile, {
        cacheControl: "31536000",
        contentType: uploadFile.type || "image/jpeg",
        upsert: false
      });
    if (upload.error) throw upload.error;
    await api("/photos", {
      method: "POST",
      body: preservedPhotoDetails(photo, {
        golfer_id: profileState.editableGolfer.id,
        storage_path: upload.data.path,
        caption: details.caption,
        visibility: details.visibility,
        is_approved: details.is_approved,
        width: uploadFile.jgpWidth,
        height: uploadFile.jgpHeight
      })
    });
    await api("/entries/photos/" + photo.id, { method: "DELETE" });
    return true;
  }

  async function saveAddedPhoto() {
    var entry = profileState.addingPhotoToEntry;
    if (!entry) return;
    var file = quick.photoEditFile && quick.photoEditFile.files ? quick.photoEditFile.files[0] : null;
    if (!file) {
      setPhotoEditStatus("Please choose a photo to add.");
      return;
    }
    if (entry.kind === "memories") {
      await api("/posts/" + entry.record.id + "/unpublish", { method: "POST" });
    }
    var caption = quick.photoEditCaption ? quick.photoEditCaption.value.trim() : "";
    var visibility = "public";
    var isApproved = true;
    var linkedType = linkedTypeForEntryKind(entry.kind);
    var linkedId = entry.record.id;
    var postId = linkedType === "memory" ? linkedId : null;
    var existingPhotos = photosForEntry(entry);
    setPhotoEditStatus("Resizing photo...");
    var uploadFile = await cappedImageFile(file);
    var path = [
      profileState.editableGolfer.id,
      Date.now() + "-" + Math.random().toString(16).slice(2) + "-" + safeFileName(uploadFile.name)
    ].join("/");
    setPhotoEditStatus("Uploading photo...");
    var upload = await authClient.storage
      .from("passport-photos")
      .upload(path, uploadFile, {
        cacheControl: "31536000",
        contentType: uploadFile.type || "image/jpeg",
        upsert: false
      });
    if (upload.error) throw upload.error;
    await api("/photos", {
      method: "POST",
      body: {
        golfer_id: profileState.editableGolfer.id,
        storage_path: upload.data.path,
        caption: caption,
        linked_type: linkedType,
        linked_id: linkedId,
        post_id: postId,
        is_cover: existingPhotos.length === 0,
        display_order: existingPhotos.length,
        visibility: visibility,
        is_approved: isApproved,
        width: uploadFile.jgpWidth,
        height: uploadFile.jgpHeight
      }
    });
    setPhotoEditStatus("Photo added.");
    profileState.addingPhotoToEntry = null;
    window.setTimeout(function () {
      window.location.reload();
    }, 650);
  }

  async function savePhotoEdit() {
    if (profileState.addingPhotoToEntry) {
      await saveAddedPhoto();
      return;
    }
    var photo = profileState.editingPhoto;
    if (!photo) return;
    if (photo.post_id) await api("/posts/" + photo.post_id + "/unpublish", { method: "POST" });
    var details = {
      caption: quick.photoEditCaption ? quick.photoEditCaption.value.trim() : "",
      visibility: "public",
      is_approved: true
    };
    setPhotoEditStatus("Updating photo...");
    var replaced = await replaceEditedPhoto(photo, details);
    if (!replaced) {
      await api("/entries/photos/" + photo.id, {
        method: "PATCH",
        body: preservedPhotoDetails(photo, details)
      });
    }
    setPhotoEditStatus("Updated.");
    profileState.editingPhoto = null;
    window.setTimeout(function () {
      window.location.reload();
    }, 650);
  }

  async function deleteEditedPhoto() {
    var photo = profileState.editingPhoto;
    if (!photo || !canEditCurrentGolfer()) return;
    if (!confirm("Delete this photo? This cannot be undone.")) return;
    setPhotoEditStatus("Deleting photo...");
    if (photo.post_id) await api("/posts/" + photo.post_id + "/unpublish", { method: "POST" });
    await api("/entries/photos/" + photo.id, { method: "DELETE" });
    profileState.editingPhoto = null;
    setPhotoEditStatus("Photo deleted. The post is now a private draft.");
    window.setTimeout(function () {
      window.location.reload();
    }, 650);
  }

  function savedCourse(course) {
    if (!profileState.publicPassport || !course?.name) return null;
    var matches = collectCourses(profileState.publicPassport).filter(function (item) {
      return item.id && comparable(item.name) === comparable(course.name) &&
        (!course.city || comparable(item.city) === comparable(course.city)) &&
        (!course.state || normalizeStateCode(item.state) === normalizeStateCode(course.state));
    });
    return matches.length === 1 ? matches[0] : null;
  }

  async function lookupBestCourse(course) {
    var name = course && course.name ? course.name : "";
    if (!name) return null;
    var known = savedCourse(course);
    if (known) return Object.assign({}, known, { existing: true });
    try {
      var payload = await api("/courses/lookup", {
        method: "POST",
        body: {
          golfer_id: profileState.editableGolfer.id,
          name: name,
          city: course.city || "",
          state: course.state || "",
          country: course.country || ""
        },
        timeoutMs: 4000
      });
      return payload.candidates && payload.candidates[0] ? payload.candidates[0] : null;
    } catch (error) {
      return null;
    }
  }

  function comparable(value) {
    return String(value || "").trim().toLowerCase();
  }

  function candidateStillMatches(candidate) {
    if (!candidate) return false;
    return comparable(candidate.name) === comparable(quick.reviewCourse.value) &&
      comparable(candidate.city) === comparable(quick.reviewCity.value) &&
      comparable(candidate.state) === comparable(quick.reviewState.value);
  }

  function inferredRibbonTags(draft, course, story) {
    var text = [
      quick.reviewTitle ? quick.reviewTitle.value : "",
      story,
      quick.note ? quick.note.value : "",
      draft && Array.isArray(draft.tags) ? draft.tags.join(" ") : ""
    ].join(" ").toLowerCase();
    var tags = draft && Array.isArray(draft.tags) ? draft.tags.slice() : [];

    if (/first\s+birdie|1st\s+birdie/.test(text)) tags.push("first birdie");
    if (/first\s+eagle|1st\s+eagle/.test(text)) tags.push("first eagle");
    if (/break(?:ing)?\s*100|broke\s*100/.test(text)) tags.push("broke 100");
    if (/break(?:ing)?\s*90|broke\s*90/.test(text)) tags.push("broke 90");
    if (/break(?:ing)?\s*80|broke\s*80/.test(text)) tags.push("broke 80");
    if (/personal\s+best|\bpb\b|lowest\s+round|low\s+round/.test(text)) tags.push("personal best");
    if (/tournament|\b2nd\b|second place|first place|won\b|winner|medal/.test(text)) tags.push("tournament moment");
    if (/great drive|memorable drive|strong drive/.test(text)) tags.push("memorable drive");
    // The actual state coin comes from the dated course history, never a manual tag.

    return uniqueStrings(tags).filter(function (tag) {
      return tag.length <= 64;
    });
  }

  function renderRibbonSuggestions(tags) {
    var suggestions = uniqueStrings(tags.filter(function (tag) { return !/^(practice lesson|new state)$/i.test(tag); })
      .concat(["first birdie","personal best","memorable drive","splash club","sand crab","rough day","putt wizard"]));
    profileState.reviewTags = profileState.reviewTags.filter(function (tag) {
      return suggestions.includes(tag);
    });
    if (!quick.ribbons) return;
    if (!suggestions.length) {
      quick.ribbons.hidden = true;
      quick.ribbons.innerHTML = "";
      return;
    }
    quick.ribbons.hidden = false;
    quick.ribbons.innerHTML = [
      '<span>Choose stamps</span>',
      '<div>',
      suggestions.map(function (tag) {
        return '<label><input type="checkbox" value="' + escapeHtml(tag) + '"' +
          (profileState.reviewTags.includes(tag) ? " checked" : "") + '>' +
          '<img loading="lazy" src="/assets/stamps/' + (STAMP_MAP[tag.toLowerCase()] || "achievement") +
          '.svg?v=2" alt=""><strong>' + escapeHtml(tag) + '</strong></label>';
      }).join(""),
      '</div>'
    ].join("");
    Array.from(quick.ribbons.querySelectorAll('input[type="checkbox"]')).forEach(function (input) {
      input.addEventListener("change", function () {
        if (input.checked) profileState.reviewTags = uniqueStrings(profileState.reviewTags.concat(input.value));
        else profileState.reviewTags = profileState.reviewTags.filter(function (tag) { return tag !== input.value; });
        renderFinishedPreview();
      });
    });
  }

  function reviewStamps(withCourse) {
    var editing = profileState.editingEntry;
    var existing = editing ? (profileState.publicPassport.stamps || []).filter(function (row) {
      return row.post_id === editing.record.id;
    }) : [];
    var stamps = existing.slice();
    if (withCourse && !stamps.length) {
      stamps.push({stamp_type:"passport",label:"Course stamp",
        x_percent:82,y_percent:20,scale:1,rotation:-8,layer_order:0,is_visible:true});
    }
    profileState.reviewTags.forEach(function (tag) {
      if (stamps.some(function (row) { return row.label.toLowerCase() === tag.toLowerCase(); })) return;
      var slot = stamps.length;
      if (slot >= 12) return;
      var columns = [82,18,40,62];
      stamps.push({stamp_type:"achievement",label:tag,x_percent:columns[slot % 4],
        y_percent:[20,52,78][Math.floor(slot/4)],scale:slot ? 0.84 : 1,
        rotation:slot % 2 ? 8 : -6,layer_order:slot,is_visible:true});
    });
    return stamps;
  }

  function renderFinishedPreview() {
    var host = document.getElementById("quick-finished-preview");
    if (!host) return;
    var title = quick.reviewTitle && quick.reviewTitle.value.trim() || "Golf memory";
    var story = quick.reviewStory && quick.reviewStory.value.trim() || "Your story will appear here.";
    var course = currentReviewCourse();
    var files = quick.reviewPhoto && quick.reviewPhoto.files && quick.reviewPhoto.files.length
      ? Array.from(quick.reviewPhoto.files)
      : quick.photo && quick.photo.files ? Array.from(quick.photo.files) : [];
    var previewStamps = reviewStamps(Boolean(course.name)).filter(function (stamp) { return stamp.is_visible !== false; });
    var previewEntry = {
      kind: "memories",
      record: {
        id: "finished-preview",
        title: title,
        story: story,
        played_on: quick.reviewDate && quick.reviewDate.value || "",
        entry_type: course.name ? "course_played" : "memory",
        tags: journalTags([]),
        publication_status: quick.reviewPublication && quick.reviewPublication.value || "draft",
        round: reviewRoundDetails(),
        tournament: reviewTournamentDetails()
      },
      course: course,
      title: title,
      story: story,
      date: quick.reviewDate && quick.reviewDate.value || "",
      previewPhotos: profileState.reviewPhotoPreviewUrl
        ? [{
          id: "preview-photo",
          signed_url: profileState.reviewPhotoPreviewUrl,
          caption: quick.reviewCaption && quick.reviewCaption.value || ""
        }]
        : [],
      previewStamps: previewStamps
    };
    host.innerHTML = renderMemoryPost(
      previewEntry,
      profileState.publicPassport && profileState.publicPassport.golfer || {},
      false
    );
    if (files.length > 1) {
      var body = host.querySelector(".post-body");
      if (body) {
        body.insertAdjacentHTML(
          "beforeend",
          '<p class="memory-post-details">' + files.length + " photos selected</p>"
        );
      }
    }
  }

  function clearReviewPhotoPreview() {
    if (profileState.reviewPhotoPreviewUrl) {
      URL.revokeObjectURL(profileState.reviewPhotoPreviewUrl);
      profileState.reviewPhotoPreviewUrl = "";
    }
    if (quick.reviewPhotoPreview) {
      quick.reviewPhotoPreview.style.backgroundImage = "";
      quick.reviewPhotoPreview.classList.remove("has-image");
      setText(quick.reviewPhotoPreview, "Add photos to this post");
    }
    if (quick.reviewPhoto) quick.reviewPhoto.value = "";
  }

  function showReviewPhotoPreview(photo, fallbackText) {
    if (!quick.reviewPhotoPreview) return;
    if (profileState.reviewPhotoPreviewUrl) {
      URL.revokeObjectURL(profileState.reviewPhotoPreviewUrl);
      profileState.reviewPhotoPreviewUrl = "";
    }
    quick.reviewPhotoPreview.style.backgroundImage = "";
    quick.reviewPhotoPreview.classList.remove("has-image");
    setText(quick.reviewPhotoPreview, fallbackText || "Add photos to this post");
    if (photo && photo.signed_url) {
      quick.reviewPhotoPreview.style.backgroundImage = 'url("' + String(photo.signed_url).replace(/"/g, "%22") + '")';
      quick.reviewPhotoPreview.classList.add("has-image");
      setText(quick.reviewPhotoPreview, "Current cover photo. Choose files to add more.");
    }
  }

  function setReviewPhotoFilePreview(file) {
    if (!quick.reviewPhotoPreview) return;
    if (profileState.reviewPhotoPreviewUrl) {
      URL.revokeObjectURL(profileState.reviewPhotoPreviewUrl);
      profileState.reviewPhotoPreviewUrl = "";
    }
    profileState.reviewPhotoPreviewUrl = file ? URL.createObjectURL(file) : "";
    quick.reviewPhotoPreview.style.backgroundImage = profileState.reviewPhotoPreviewUrl
      ? "url(" + profileState.reviewPhotoPreviewUrl + ")"
      : "";
    quick.reviewPhotoPreview.classList.toggle("has-image", Boolean(file));
    var count = quick.reviewPhoto && quick.reviewPhoto.files ? quick.reviewPhoto.files.length : 0;
    setText(quick.reviewPhotoPreview, file
      ? count + " photo" + (count === 1 ? "" : "s") + " selected"
      : "Add photos to this post");
    renderFinishedPreview();
  }

  function currentReviewCourse() {
    return {
      name: quick.reviewCourse ? quick.reviewCourse.value : "",
      city: quick.reviewCity ? quick.reviewCity.value : "",
      state: quick.reviewState ? quick.reviewState.value : ""
    };
  }

  function refreshRibbonSuggestionsFromReview() {
    renderRibbonSuggestions(inferredRibbonTags(
      { tags: profileState.baseReviewTags },
      currentReviewCourse(),
      quick.reviewStory ? quick.reviewStory.value : ""
    ));
  }

  async function prepareReview(draft) {
    var noteCourse = coursePartsFromText(quick.course ? quick.course.value : "");
    var draftCourse = draft && draft.course && draft.course.name ? draft.course : null;
    var course = draftCourse || noteCourse;
    var story = draft && draft.story ? draft.story : (quick.note ? quick.note.value.trim() : "");
    if (!story) {
      throw new Error("Add a story before reviewing.");
    }
    var candidate = await lookupBestCourse(course);
    profileState.courseCandidate = candidate;

    quick.reviewCourse.value = candidate && candidate.name ? candidate.name : (course.name || "");
    quick.reviewCity.value = candidate && candidate.city ? candidate.city : (course.city || "");
    quick.reviewState.value = candidate && candidate.state ? candidate.state : (course.state || "");
    if (quick.reviewTitle) {
      quick.reviewTitle.value = draft && draft.title
        ? draft.title
        : ((course.name || "").trim() ? (course.name || "").trim() + " memory" : story.slice(0, 70));
    }
    quick.reviewStory.value = story;
    if (quick.reviewDate) quick.reviewDate.value = quick.date && quick.date.value || "";
    [quick.reviewScore, quick.reviewHoles, quick.reviewTees, quick.reviewEvent, quick.reviewDivision, quick.reviewFinish]
      .forEach(function (field) { if (field) field.value = ""; });
    profileState.baseReviewTags = draft && Array.isArray(draft.tags) ? draft.tags : [];
    renderRibbonSuggestions(inferredRibbonTags(draft, course, story));
    quick.reviewCaption.value = quick.reviewCaption.value || "";
    if (quick.reviewPhoto && quick.reviewPhoto.files && !quick.reviewPhoto.files.length) {
      var composeFile = quick.photo && quick.photo.files ? quick.photo.files[0] : null;
      var composeCount = quick.photo && quick.photo.files ? quick.photo.files.length : 0;
      showReviewPhotoPreview(null, composeFile
        ? composeCount + " photo" + (composeCount === 1 ? "" : "s") + " selected"
        : "Add photos to this post");
      if (composeFile) setReviewPhotoFilePreview(composeFile);
    }
    setQuickStatus(candidate?.existing ? "Using a course already in this passport." :
      candidate ? "Course verified with Google Places." : "Review the story before saving.");
    showQuickPanel("review");
    renderFinishedPreview();
  }

  async function draftWithBuiltInAi() {
    if (!profileState.features || !profileState.features.built_in_ai_configured) {
      throw new Error("Built-in AI is not configured.");
    }
    if (!profileState.me.profile.has_ai_access) {
      throw new Error("This account does not have built-in AI access.");
    }
    var controller = new AbortController();
    var startedAt = Date.now();
    var lastProgressSecond = 0;
    var progressTimer = window.setInterval(function () {
      var elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
      if (elapsedSeconds < 10 || elapsedSeconds - lastProgressSecond < 10) return;
      lastProgressSecond = elapsedSeconds;
      var reassurance = elapsedSeconds >= 60
        ? " This request will stop at 90 seconds if it does not finish."
        : " Your story and photos are safe.";
      setQuickStatus(
        "Still drafting... " + elapsedSeconds + " seconds elapsed." + reassurance,
        "working"
      );
    }, 1000);
    var timeout = window.setTimeout(function () {
      controller.abort();
    }, 90000);

    setQuickStatus(
      "AI request sent. Drafting your memory now—please keep this window open.",
      "working"
    );
    try {
      var payload = await api("/ai/draft-entry", {
        method: "POST",
        signal: controller.signal,
        body: {
          golfer_id: profileState.editableGolfer.id,
          note: quickDraftSourceNote()
        }
      });
      setQuickStatus("AI draft received. Verifying the course details...", "working");
      await prepareReview(payload.draft || {});
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw new Error(
          "AI drafting took longer than 90 seconds and stopped. Your story and photos are still here—tap Draft with AI to retry, or save manually."
        );
      }
      throw error;
    } finally {
      window.clearInterval(progressTimer);
      window.clearTimeout(timeout);
    }
  }

  async function createCourseFromReview() {
    var name = quick.reviewCourse.value.trim();
    if (!name) return null;
    if (profileState.editingEntry && profileState.editingEntry.course) {
      var existingCourse = profileState.editingEntry.course;
      var unchanged =
        comparable(existingCourse.name) === comparable(quick.reviewCourse.value) &&
        comparable(existingCourse.city) === comparable(quick.reviewCity.value) &&
        comparable(normalizeStateCode(existingCourse.state)) === comparable(normalizeStateCode(quick.reviewState.value));
      if (unchanged) return existingCourse.id || null;
    }
    var candidate = candidateStillMatches(profileState.courseCandidate) ? profileState.courseCandidate : null;
    if (candidate?.existing) return candidate.id;
    var state = quick.reviewState.value.trim();
    if (state && quick.reviewCity.value.trim()) {
      var known = savedCourse(currentReviewCourse());
      if (known) return known.id;
    }
    var country = candidate && candidate.country
      ? candidate.country
      : (canadianProvinceCodes.includes(normalizeStateCode(state)) ? "Canada" : "United States");
    var payload = await api("/courses", {
      method: "POST",
      body: {
        golfer_id: profileState.editableGolfer.id,
        name: name,
        city: quick.reviewCity.value.trim(),
        state: state,
        country: country,
        latitude: candidate ? candidate.latitude : null,
        longitude: candidate ? candidate.longitude : null,
        verification_status: candidate ? "verified" : "manual",
        verification_source: candidate ? "google_places" : "manual_admin",
        source_place_id: candidate ? candidate.source_place_id : "",
      }
    });
    return payload.course.id;
  }

  function memoryTitle() {
    if (quick.reviewTitle && quick.reviewTitle.value.trim()) return quick.reviewTitle.value.trim();
    if (quick.reviewCourse.value.trim()) return quick.reviewCourse.value.trim() + " memory";
    var text = quick.reviewStory.value.trim() || "Golf memory";
    return text.slice(0, 70);
  }

  function reviewRoundDetails() {
    var score = quick.reviewScore && quick.reviewScore.value
      ? Number(quick.reviewScore.value)
      : null;
    var holes = quick.reviewHoles && quick.reviewHoles.value
      ? Number(quick.reviewHoles.value)
      : null;
    var tees = quick.reviewTees ? quick.reviewTees.value.trim() : "";
    return score || holes || tees ? { score: score, holes: holes, tees: tees || null } : null;
  }

  function reviewTournamentDetails() {
    var eventName = quick.reviewEvent ? quick.reviewEvent.value.trim() : "";
    if (!eventName) return null;
    return {
      event_name: eventName,
      division: quick.reviewDivision ? quick.reviewDivision.value.trim() || null : null,
      finish: quick.reviewFinish ? quick.reviewFinish.value.trim() || null : null
    };
  }

  function safeFileName(value) {
    return String(value || "photo")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "photo";
  }

  function jpegFileName(value) {
    var base = safeFileName(value).replace(/\.[^.]+$/, "");
    return (base || "photo") + ".jpg";
  }

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read the image file."));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) {
          resolve(blob);
          return;
        }
        reject(new Error("Could not resize the photo."));
      }, type, quality);
    });
  }

  async function cappedImageFile(file, maxDimension, quality) {
    if (!file) return null;
    if (!/^image\//.test(file.type || "")) throw new Error("Choose an image file.");

    var image = await loadImageFile(file);
    var width = image.naturalWidth || image.width;
    var height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("Could not read the image size.");

    var dimensionLimit = Number(maxDimension) || MAX_PHOTO_DIMENSION;
    var outputQuality = Number(quality) || PHOTO_JPEG_QUALITY;
    var scale = Math.min(1, dimensionLimit / Math.max(width, height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    var context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    var blob = await canvasToBlob(canvas, "image/jpeg", outputQuality);
    var output = new File([blob], jpegFileName(file.name), {
      type: "image/jpeg",
      lastModified: Date.now()
    });
    output.jgpWidth = canvas.width;
    output.jgpHeight = canvas.height;
    return output;
  }

  async function uploadQuickPhoto(memoryId) {
    var reviewFiles = quick.reviewPhoto && quick.reviewPhoto.files
      ? Array.from(quick.reviewPhoto.files)
      : [];
    var composeFiles = quick.photo && quick.photo.files ? Array.from(quick.photo.files) : [];
    var files = reviewFiles.length ? reviewFiles : composeFiles;
    var existingPhotos = profileState.editingEntry ? photosForEntry(profileState.editingEntry) : [];
    if (!files.length) {
      var existingPhoto = profileState.editingEntry ? photosForEntry(profileState.editingEntry)[0] || null : null;
      if (existingPhoto) {
        await api("/entries/photos/" + existingPhoto.id, {
          method: "PATCH",
          body: {
            caption: quick.reviewCaption.value.trim(),
            visibility: "public",
            is_approved: true
          }
        });
      }
      return;
    }
    var linkedType = profileState.editingEntry
      ? linkedTypeForEntryKind(profileState.editingEntry.kind)
      : "memory";
    var startIndex = profileState.editingEntry
      ? 0
      : Math.min(profileState.pendingQuickUploadedCount, files.length);
    for (var index = startIndex; index < files.length; index += 1) {
      setQuickStatus("Resizing photo " + (index + 1) + " of " + files.length + "...");
      var uploadFile = await cappedImageFile(files[index]);
      var path = [
        profileState.editableGolfer.id,
        Date.now() + "-" + Math.random().toString(16).slice(2) + "-" + safeFileName(uploadFile.name)
      ].join("/");
      setQuickStatus("Uploading photo " + (index + 1) + " of " + files.length + "...");
      var upload = await authClient.storage
        .from("passport-photos")
        .upload(path, uploadFile, {
          cacheControl: "31536000",
          contentType: uploadFile.type || "image/jpeg",
          upsert: false
        });
      if (upload.error) throw upload.error;
      await api("/photos", {
        method: "POST",
        body: {
          golfer_id: profileState.editableGolfer.id,
          storage_path: path,
          caption: quick.reviewCaption.value.trim(),
          linked_type: linkedType,
          linked_id: memoryId,
          post_id: linkedType === "memory" ? memoryId : null,
          is_cover: existingPhotos.length === 0 && index === 0,
          display_order: existingPhotos.length + index,
          width: uploadFile.jgpWidth,
          height: uploadFile.jgpHeight
        }
      });
      if (!profileState.editingEntry) profileState.pendingQuickUploadedCount = index + 1;
    }
  }

  function openProfilePhotoModal() {
    if (!profileUi.photoModal || !profileState.publicPassport) return;
    var golfer = profileState.publicPassport.golfer || {};
    renderGolferProfile(golfer);
    if (canEditCurrentGolfer()) {
      if (profileUi.editName) profileUi.editName.value = golfer.display_name || "";
      if (profileUi.editState) profileUi.editState.value = golfer.home_state || "";
      if (profileUi.editHeadline) profileUi.editHeadline.value = golfer.headline || "";
      if (profileUi.editBio) profileUi.editBio.value = golfer.bio || "";
      if (profileUi.editMode) profileUi.editMode.value = golfer.passport_mode || "private";
      setText(profileUi.editStatus, "");
    }
    setHidden(profileUi.photoModal, false);
  }

  function closeProfilePhotoModal() {
    setHidden(profileUi.photoModal, true);
  }

  async function signOutFromProfile() {
    if (!authClient || !profileState.session) return;
    if (profileState.profilePhotoSaving) {
      setText(shareStatus, "Wait for the profile photo to finish saving before signing out.");
      return;
    }
    await authClient.auth.signOut();
    profileState.session = null;
    profileState.me = null;
    profileState.editableGolfer = null;
    renderEditControls();
    closeProfilePhotoModal();
    window.location.reload();
  }

  async function saveProfileEdits() {
    if (!canEditCurrentGolfer() || !profileState.editableGolfer) return;
    var name = profileUi.editName ? profileUi.editName.value.trim() : "";
    if (!name) throw new Error("Golfer name is required.");
    setText(profileUi.editStatus, "Saving profile...");
    var result = await api("/golfers/" + profileState.editableGolfer.id, {
      method: "PATCH",
      body: {
        display_name: name,
        home_state: profileUi.editState ? profileUi.editState.value.trim() : "",
        headline: profileUi.editHeadline ? profileUi.editHeadline.value.trim() : "",
        bio: profileUi.editBio ? profileUi.editBio.value.trim() : "",
        passport_mode: profileUi.editMode ? profileUi.editMode.value : "private"
      }
    });
    profileState.editableGolfer = result.golfer;
    profileState.publicPassport.golfer = result.golfer;
    renderGolferProfile(result.golfer);
    setText(profileUi.editStatus, "Profile saved.");
  }

  async function uploadProfilePhoto() {
    if (profileState.profilePhotoSaving) {
      setText(shareStatus, "The selected profile photo is still saving...");
      return;
    }
    if (!canEditCurrentGolfer()) {
      openProfilePhotoModal();
      return;
    }
    var file = profileUi.photoInput && profileUi.photoInput.files ? profileUi.photoInput.files[0] : null;
    if (!file) return;
    if (!authClient || !profileState.editableGolfer) throw new Error("Sign in before updating the profile photo.");
    var previewUrl = URL.createObjectURL(file);
    var golfer = (profileState.publicPassport && profileState.publicPassport.golfer) || profileState.editableGolfer || {};
    var previousPhoto = profilePhotoFromData(profileState.publicPassport);
    var previewPhoto = { signed_url: previewUrl, caption: PROFILE_PHOTO_CAPTION };
    setProfilePhotoElement(profileUi.photoButton, golfer, previewPhoto);
    setProfilePhotoElement(profileUi.photoModalImage, golfer, previewPhoto);
    setText(shareStatus, "Profile photo selected. Saving...");
    profileState.profilePhotoSaving = true;
    if (profileUi.changePhoto) profileUi.changePhoto.disabled = true;
    try {
      var uploadFile = await cappedImageFile(
        file,
        PROFILE_PHOTO_MAX_DIMENSION,
        PROFILE_PHOTO_JPEG_QUALITY
      );
      var path = [
        profileState.editableGolfer.id,
        "profile",
        Date.now() + "-" + Math.random().toString(16).slice(2) + "-" + safeFileName(uploadFile.name)
      ].join("/");
      var upload = await authClient.storage
        .from("passport-photos")
        .upload(path, uploadFile, {
          cacheControl: "31536000",
          contentType: uploadFile.type || "image/jpeg",
          upsert: false
        });
      if (upload.error) throw upload.error;
      var result = await api("/golfers/" + profileState.editableGolfer.id + "/profile-photo", {
        method: "PUT",
        body: {
          storage_path: path,
          caption: PROFILE_PHOTO_CAPTION,
          width: uploadFile.jgpWidth,
          height: uploadFile.jgpHeight
        }
      });
      var savedPhoto = result && result.photo ? result.photo : null;
      if (!savedPhoto || !savedPhoto.id) {
        throw new Error("The upload finished, but the saved profile photo was not returned.");
      }
      var storedPreviewUrl = secureAssetUrl(savedPhoto.signed_url || "");
      if (!storedPreviewUrl && savedPhoto.image_url) {
        try {
          var imageResponse = await fetchWithTimeout(
            savedPhoto.image_url,
            { headers: authHeaders() },
            PHOTO_LOAD_TIMEOUT_MS
          );
          if (imageResponse.ok) {
            storedPreviewUrl = URL.createObjectURL(await imageResponse.blob());
          }
        } catch (previewError) {
          storedPreviewUrl = "";
        }
      }
      var normalizedPhoto = Object.assign({}, savedPhoto, {
        caption: PROFILE_PHOTO_CAPTION,
        linked_type: "golfer",
        signed_url: storedPreviewUrl || previewUrl
      });
      if (!profileState.publicPassport) profileState.publicPassport = { golfer: golfer, photos: [] };
      profileState.publicPassport.photos = [normalizedPhoto].concat(
        (profileState.publicPassport.photos || []).filter(function (photo) {
          return !isProfilePhoto(photo);
        })
      );
      renderGolferProfile(golfer);
      renderPhotos(profileState.publicPassport.photos || [], golfer);
      setText(shareStatus, "Profile photo updated.");
      if (storedPreviewUrl) URL.revokeObjectURL(previewUrl);
    } catch (error) {
      setProfilePhotoElement(profileUi.photoButton, golfer, previousPhoto);
      setProfilePhotoElement(profileUi.photoModalImage, golfer, previousPhoto);
      URL.revokeObjectURL(previewUrl);
      throw new Error("Profile photo did not save: " + error.message);
    } finally {
      profileState.profilePhotoSaving = false;
      if (profileUi.changePhoto) profileUi.changePhoto.disabled = false;
      if (profileUi.photoInput) profileUi.photoInput.value = "";
    }
  }

  async function saveQuickReview() {
    setQuickStatus("Saving memory...");
    var courseId;
    if (!profileState.editingEntry && profileState.pendingQuickCourseResolved) {
      courseId = profileState.pendingQuickCourseId;
    } else {
      courseId = await createCourseFromReview();
      if (!profileState.editingEntry) {
        profileState.pendingQuickCourseId = courseId;
        profileState.pendingQuickCourseResolved = true;
      }
    }
    if (profileState.editingEntry) {
      await updateQuickEntry(courseId);
      return;
    }
    var postBody = {
      golfer_id: profileState.editableGolfer.id,
      course_id: courseId,
      title: memoryTitle(),
      entry_type: courseId ? "course_played" : "memory",
      played_on: quick.reviewDate && quick.reviewDate.value || null,
      story: quick.reviewStory.value.trim(),
      private_note: quick.note.value.trim(),
      tags: journalTags([]),
      round: reviewRoundDetails(),
      tournament: reviewTournamentDetails()
    };
    var payload;
    if (profileState.pendingQuickPostId) {
      payload = await api("/posts/" + profileState.pendingQuickPostId, {
        method: "PATCH",
        body: postBody
      });
    } else {
      payload = await api("/posts", {
        method: "POST",
        body: postBody
      });
      profileState.pendingQuickPostId = payload.post.id;
    }
    await uploadQuickPhoto(payload.post.id);
    var achievementTags = ["first birdie", "first eagle", "broke 100", "broke 90", "broke 80", "personal best", "tournament moment"];
    if (!profileState.pendingQuickAchievementsSaved) {
      await Promise.all(profileState.reviewTags.filter(function (tag) {
        return achievementTags.includes(tag.toLowerCase());
      }).map(function (tag) {
        return api("/achievements", {
          method: "POST",
          body: {
            golfer_id: profileState.editableGolfer.id,
            post_id: payload.post.id,
            course_id: courseId,
            title: tag.replace(/\b\w/g, function (letter) { return letter.toUpperCase(); }),
            achievement_type: tag,
            achieved_on: quick.reviewDate && quick.reviewDate.value || null,
            story: quick.reviewStory.value.trim(),
            visibility: "private",
            is_approved: false
          }
        });
      }));
      profileState.pendingQuickAchievementsSaved = true;
    }
    var stamps = reviewStamps(Boolean(courseId));
    if (stamps.length) {
      await api("/posts/" + payload.post.id + "/stamps", {
        method: "PUT",
        body: { stamps: stamps.slice(0, 12) }
      });
    }
    if (quick.reviewPublication && quick.reviewPublication.value === "shared") {
      await api("/posts/" + payload.post.id + "/publish", { method: "POST" });
      setQuickStatus("Published.");
    } else {
      setQuickStatus("Draft saved privately.");
    }
    // Open the saved entry even when the author started on a filtered tab.
    var destination = new URL(location.href);
    destination.searchParams.delete("course");
    destination.searchParams.delete("state");
    destination.hash = "post-" + payload.post.id;
    history.replaceState(null, "", destination);
    window.setTimeout(function () {
      window.location.reload();
    }, 650);
  }

  function editedEntryPayload(courseId) {
    var entry = profileState.editingEntry;
    var record = entry.record;
    var base = {
      course_id: courseId,
      visibility: "public",
      is_approved: true
    };
    var editedDate = quick.reviewDate && quick.reviewDate.value ? quick.reviewDate.value : null;
    if (entry.kind === "memories") {
      return Object.assign(base, {
        round_id: record.round_id || null,
        title: memoryTitle(),
        entry_type: record.entry_type || "memory",
        played_on: editedDate || record.played_on || null,
        story: quick.reviewStory.value.trim(),
        private_note: record.private_note || "",
        tags: journalTags(record.tags || []),
        round: reviewRoundDetails(),
        tournament: reviewTournamentDetails()
      });
    }
    if (entry.kind === "rounds") {
      return Object.assign(base, {
        played_on: editedDate || record.played_on || null,
        score: record.score || null,
        holes: record.holes || null,
        tees: record.tees || null,
        notes: quick.reviewStory.value.trim(),
        story: quick.reviewStory.value.trim()
      });
    }
    if (entry.kind === "achievements") {
      return Object.assign(base, {
        title: memoryTitle(),
        achievement_type: record.achievement_type || null,
        achieved_on: editedDate || record.achieved_on || null,
        round_id: record.round_id || null,
        value: record.value || null,
        story: quick.reviewStory.value.trim()
      });
    }
    if (entry.kind === "tournaments") {
      return Object.assign(base, {
        event_name: memoryTitle(),
        played_on: editedDate || record.played_on || null,
        division: record.division || null,
        score: record.score || null,
        finish: record.finish || null,
        result_url: record.result_url || null,
        story: quick.reviewStory.value.trim()
      });
    }
    return base;
  }

  async function updateQuickEntry(courseId) {
    var entry = profileState.editingEntry;
    if (!entry) return;
    if (!quick.reviewStory.value.trim()) throw new Error("Story is required.");
    setQuickStatus("Updating entry...");
    await api(entry.kind === "memories" ? "/posts/" + entry.record.id : "/entries/" + entry.kind + "/" + entry.record.id, {
      method: "PATCH",
      body: editedEntryPayload(courseId)
    });
    await uploadQuickPhoto(entry.record.id);
    if (entry.kind === "memories" && profileState.reviewTags.length) {
      await saveStampModels(entry.record.id, reviewStamps(Boolean(courseId)));
    }
    if (entry.kind === "memories" && quick.reviewPublication && quick.reviewPublication.value === "shared") {
      await api("/posts/" + entry.record.id + "/publish", { method: "POST" });
      setQuickStatus("Updated and published.");
    } else {
      setQuickStatus("Changes saved as a private draft.");
    }
    profileState.editingEntry = null;
    window.setTimeout(function () {
      window.location.reload();
    }, 650);
  }

  function bindQuickAdd() {
    if (!quick.open) return;
    quick.open.addEventListener("click", openQuickAdd);
    if (quick.close) quick.close.addEventListener("click", closeQuickAdd);
    if (quick.backdrop) {
      quick.backdrop.addEventListener("click", function (event) {
        if (event.target === quick.backdrop) closeQuickAdd();
      });
    }
    if (quick.photo) {
      quick.photo.addEventListener("change", function () {
        var file = quick.photo.files && quick.photo.files[0];
        var count = quick.photo.files ? quick.photo.files.length : 0;
        setText(quick.photoPreview, file
          ? count + " photo" + (count === 1 ? "" : "s") + " selected"
          : "Add optional photos");
        if (quick.photoPreview) {
          if (profileState.quickPhotoPreviewUrl) {
            URL.revokeObjectURL(profileState.quickPhotoPreviewUrl);
            profileState.quickPhotoPreviewUrl = "";
          }
          profileState.quickPhotoPreviewUrl = file ? URL.createObjectURL(file) : "";
          quick.photoPreview.style.backgroundImage = profileState.quickPhotoPreviewUrl
            ? "url(" + profileState.quickPhotoPreviewUrl + ")"
            : "";
          quick.photoPreview.classList.toggle("has-image", Boolean(file));
        }
      });
    }
    if (quick.reviewPhoto) {
      quick.reviewPhoto.addEventListener("change", function () {
        var file = quick.reviewPhoto.files && quick.reviewPhoto.files[0];
        setReviewPhotoFilePreview(file || null);
      });
    }
    if (quick.saveManual) {
      quick.saveManual.addEventListener("click", function () {
        quick.saveManual.disabled = true;
        quick.saveManual.textContent = "Preparing story…";
        prepareReview({}).catch(function (error) {
          setQuickStatus(error.message);
        }).finally(function () {
          quick.saveManual.disabled = false;
          quick.saveManual.textContent = "Review & add stamps →";
        });
      });
    }
    if (quick.draftAi) {
      quick.draftAi.addEventListener("click", function () {
        if (profileState.quickAiInFlight) return;
        setQuickAiBusy(true);
        draftWithBuiltInAi().catch(function (error) {
          setQuickStatus(error.message, "error");
        }).finally(function () {
          setQuickAiBusy(false);
        });
      });
    }
    if (quick.copyAiPrompt) {
      quick.copyAiPrompt.addEventListener("click", function () {
        var prompt = freeAiPrompt(quickDraftSourceNote());
        if (!navigator.clipboard) {
          setQuickStatus(prompt);
          return;
        }
        navigator.clipboard.writeText(prompt).then(function () {
          setQuickStatus("Free prompt copied. Paste it into your AI tool, then bring the polished story back for review.");
        }).catch(function () {
          setQuickStatus("Could not copy the prompt. Continue manually instead.");
        });
      });
    }
    if (quick.editCompose) quick.editCompose.addEventListener("click", function () { showQuickPanel("compose"); });
    [quick.reviewTitle, quick.reviewStory, quick.reviewCourse, quick.reviewCity, quick.reviewState].forEach(function (field) {
      if (!field) return;
      field.addEventListener("input", function () {
        refreshRibbonSuggestionsFromReview();
        renderFinishedPreview();
      });
    });
    [
      quick.reviewDate, quick.reviewScore, quick.reviewHoles, quick.reviewTees,
      quick.reviewEvent, quick.reviewDivision, quick.reviewFinish,
      quick.reviewCaption, quick.reviewPublication
    ]
      .forEach(function (field) {
        if (field) field.addEventListener("input", renderFinishedPreview);
      });
    quick.reviewPublication.addEventListener("change", function () {
      setQuickSaveBusy(profileState.quickSaveInFlight);
    });
    document.getElementById("lesson-choice").addEventListener("change", renderFinishedPreview);
    if (quick.saveReview) {
      quick.saveReview.addEventListener("click", function () {
        if (profileState.quickSaveInFlight) return;
        setQuickSaveBusy(true);
        saveQuickReview().catch(function (error) {
          setQuickStatus(error.message === "Failed to fetch"
            ? "The connection was interrupted after part of the memory saved. Tap the save button again to resume."
            : error.message);
        }).finally(function () {
          setQuickSaveBusy(false);
        });
      });
    }
    if (quick.photoEditCancel) quick.photoEditCancel.addEventListener("click", closeQuickAdd);
    if (quick.photoEditDelete) {
      quick.photoEditDelete.addEventListener("click", function () {
        if (profileState.photoEditSaving) return;
        setPhotoEditBusy(true);
        deleteEditedPhoto().catch(function (error) {
          setPhotoEditStatus(error.message);
        }).finally(function () {
          setPhotoEditBusy(false);
        });
      });
    }
    if (quick.photoEditSave) {
      quick.photoEditSave.addEventListener("click", function () {
        if (profileState.photoEditSaving) return;
        setPhotoEditBusy(true);
        savePhotoEdit().catch(function (error) {
          setPhotoEditStatus(error.message);
        }).finally(function () {
          setPhotoEditBusy(false);
        });
      });
    }
  }

  function bindProfilePhoto() {
    if (profileUi.photoButton) {
      profileUi.photoButton.addEventListener("click", function () {
        openProfilePhotoModal();
      });
    }
    if (profileUi.editOpen) profileUi.editOpen.addEventListener("click", openProfilePhotoModal);
    if (profileUi.changePhoto) {
      profileUi.changePhoto.addEventListener("click", function () {
        if (!canEditCurrentGolfer() || !profileUi.photoInput) return;
        setText(profileUi.editStatus, "Choose a profile photo to upload.");
        profileUi.photoInput.click();
      });
    }
    if (profileUi.ownerForm) {
      profileUi.ownerForm.addEventListener("submit", function (event) {
        event.preventDefault();
        saveProfileEdits().catch(function (error) {
          setText(profileUi.editStatus, error.message);
        });
      });
    }
    if (profileUi.signOut) {
      profileUi.signOut.addEventListener("click", function () {
        signOutFromProfile().catch(function (error) {
          setText(shareStatus, error.message);
        });
      });
    }
    if (profileUi.photoInput) {
      profileUi.photoInput.addEventListener("change", function () {
        uploadProfilePhoto().catch(function (error) {
          setText(shareStatus, error.message);
        });
      });
    }
    if (profileUi.photoModalClose) {
      profileUi.photoModalClose.addEventListener("click", closeProfilePhotoModal);
    }
    if (profileUi.photoModal) {
      profileUi.photoModal.addEventListener("click", function (event) {
        if (event.target === profileUi.photoModal) closeProfilePhotoModal();
      });
    }
  }

  function journalTags(existing) {
    var tags = existing.filter(function (tag) { return tag !== "Practice lesson"; }).concat(profileState.reviewTags);
    if (document.getElementById("lesson-choice").checked) tags.push("Practice lesson");
    return uniqueStrings(tags);
  }

  function renderRangeDays(data) {
    var section = document.getElementById("training");
    if (!section) return;
    var days = data.owner && Array.isArray(data.range_days) ? data.range_days : [];
    section.hidden = !days.length;
    var list = document.getElementById("range-day-list");
    list.replaceChildren();
    days.forEach(function (day) {
      var link = document.createElement("a");
      link.href = "/training/?session=" + encodeURIComponent(day.id);
      var date = document.createElement("time");
      date.dateTime = day.played_on;
      date.textContent = new Date(day.played_on + "T12:00:00").toLocaleDateString("en-US", {
        month: "short", day: "numeric", year: "numeric"
      });
      var title = document.createElement("strong");
      title.textContent = day.headline;
      var action = document.createElement("span");
      action.textContent = "Review swings →";
      link.append(date, title, action);
      list.append(link);
    });
  }

  function renderPublicPassport(data) {
    document.querySelector(".profile-hero").hidden = false;
    renderRangeDays(data);
    Array.from(document.querySelectorAll("[data-passport-content]")).forEach(function (section) {
      section.hidden = false;
    });
    Array.from(document.querySelectorAll("[data-passport-nav]")).forEach(function (link) {
      link.hidden = false;
    });
    var golfer = data.golfer || {};
    var covers = new Map();
    (data.course_covers || []).forEach(function (cover) {
      var url = secureAssetUrl(cover.url);
      if (cover.id && cover.credit && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(url)) {
        covers.set(cover.id, Object.assign({}, cover, { url: url }));
      }
    });
    function withCover(course) {
      var cover = course && covers.get(course.id);
      return cover ? Object.assign({}, course, { cover: cover, photo_url: cover.url }) : course;
    }
    var postRows = Array.isArray(data.posts) ? data.posts.map(function (post) {
      return Object.assign({}, post, {
        courses: withCover(post.course || post.courses || null)
      });
    }) : (Array.isArray(data.memories) ? data.memories : []);
    var photoRows = Array.isArray(data.photos) ? data.photos.map(function (photo) {
      return Object.assign({}, photo, {
        signed_url: secureAssetUrl(photo.signed_url || photo.image_url || null),
        linked_type: photo.linked_type || (photo.post_id ? "memory" : null),
        linked_id: photo.post_id || photo.linked_id || null
      });
    }) : [];
    var normalized = {
      golfer: golfer,
      rounds: [],
      memories: postRows,
      achievements: Array.isArray(data.achievements) ? data.achievements : [],
      tournaments: [],
      courses: Array.isArray(data.courses) ? data.courses.map(withCover) : [],
      photos: photoRows,
      goals: Array.isArray(data.goals) ? data.goals : [],
      stamps: Array.isArray(data.stamps) ? data.stamps : []
    };
    var courses = collectCourses(normalized);
    var mapFrame = document.querySelector(".profile-map-frame");
    if (mapFrame && mapFrame.contentWindow) {
      mapFrame.contentWindow.postMessage({
        source: "jgp-passport-data",
        courses: courses
      }, window.location.origin);
    }
    profileState.publicPassport = normalized;
    if (quick.course && canEditCurrentGolfer()) {
      var choices = document.getElementById("saved-courses") || document.createElement("datalist");
      choices.id = "saved-courses";
      choices.replaceChildren(...courses.map(function (course) {
        var option = document.createElement("option");
        option.value = course.state ? [course.name,course.city || "",course.state].join(", ") : course.name;
        return option;
      }));
      quick.course.after(choices);
      quick.course.setAttribute("list", choices.id);
    }
    window.StateStamps.mount(data, normalized.memories, readableDate);
    if (shareButton) {
      shareButton.hidden = golfer.passport_mode !== "public" && !canEditCurrentGolfer();
    }
    var filterParams = new URLSearchParams(window.location.search);
    if (!profileState.selectedState) profileState.selectedState = normalizeStateCode(filterParams.get("state") || "");
    if (!profileState.selectedCourseKey) profileState.selectedCourseKey = filterParams.get("course") || "";
    if (
      profileState.selectedCourseKey &&
      !courses.some(function (course) { return courseKey(course) === profileState.selectedCourseKey; })
    ) {
      profileState.selectedCourseKey = "";
    }

    renderGolferProfile(golfer);
    renderStats(normalized);
    renderCourseCards(courses, golfer);
    renderSelectedCoursePanel(courses, normalized, golfer);
    renderMapNotes(courses, golfer);
    renderPostFeed(normalized.memories, golfer);
    renderGolfResume(normalized);
    renderAchievements(normalized.achievements, golfer, courses);
    renderTournaments(normalized.tournaments, golfer);
    renderGoals(normalized.goals, golfer);
    window.Journal.mount(profileState, data, api, openQuickAdd, renderCourseNavigation, updatePassportFilterUrl);
  }

  function clearPassportError() {
    var panel = document.getElementById("passport-load-error");
    if (panel) panel.remove();
    Array.from(document.querySelectorAll("[data-passport-error-hidden]")).forEach(function (node) {
      node.hidden = node.getAttribute("data-passport-error-hidden") === "true";
      node.removeAttribute("data-passport-error-hidden");
    });
  }

  function passportLoadErrorDetails(error) {
    var status = Number(error && error.status || 0);
    if (status === 401 || status === 403 || status === 404) {
      return {
        title: "Passport unavailable",
        message: "This passport is private, link-only, or no longer available. Open the complete share link from its owner or sign in.",
        retry: false
      };
    }
    if (error && error.name === "TimeoutError") {
      return {
        title: "The passport is taking longer than expected",
        message: "The request timed out before any data was changed. Check your connection and try again.",
        retry: true
      };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        title: "You appear to be offline",
        message: "Reconnect to the internet, then try loading the passport again.",
        retry: true
      };
    }
    if (status === 429) {
      return {
        title: "The passport service is busy",
        message: "Too many requests reached the service at once. Wait a moment, then try again.",
        retry: true
      };
    }
    if (status >= 500) {
      return {
        title: "The passport service is temporarily unavailable",
        message: "The passport information is still safe. The service could not respond just now, so please try again.",
        retry: true
      };
    }
    return {
      title: "We could not reach the passport service",
      message: "The connection was interrupted before the passport loaded. Check your connection and try again.",
      retry: true
    };
  }

  function renderPassportError(message, options) {
    options = options || {};
    var main = document.querySelector("main");
    if (!main) return;
    var panel = document.getElementById("passport-load-error");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "passport-load-error";
      panel.className = "profile-section";
      panel.setAttribute("role", "alert");
      var profileHero = main.querySelector(":scope > .profile-hero");
      if (profileHero) profileHero.insertAdjacentElement("afterend", panel);
      else main.prepend(panel);
    }
    if (!options.preserveContent) {
      main.querySelector(".profile-hero").hidden = true;
      Array.from(document.querySelectorAll("[data-passport-nav]")).forEach(function (link) {
        link.hidden = true;
      });
      if (shareButton) shareButton.hidden = true;
      Array.from(main.children).forEach(function (node) {
        if (node === panel || node.classList.contains("profile-hero")) return;
        if (!node.hasAttribute("data-passport-error-hidden")) {
          node.setAttribute("data-passport-error-hidden", node.hidden ? "true" : "false");
        }
        node.hidden = true;
      });
    }
    var retryHtml = options.retry
      ? '<button class="button primary" type="button" data-passport-retry>Try Again</button>'
      : "";
    panel.innerHTML = [
      '<div class="section-heading compact-heading">',
      '<p class="eyebrow">Passport status</p>',
      "<h2>" + escapeHtml(options.title || "We could not load this passport.") + "</h2>",
      "<p>" + escapeHtml(message) + "</p>",
      '<div class="actions">',
      retryHtml,
      '<a class="button secondary" href="/account/?return=' + encodeURIComponent(window.location.pathname + window.location.search) + '">Sign In</a>',
      '<a class="button secondary" href="/">Return Home</a>',
      "</div>",
      "</div>"
    ].join("");
    var retryButton = panel.querySelector("[data-passport-retry]");
    if (retryButton) {
      retryButton.addEventListener("click", function () {
        retryButton.disabled = true;
        retryButton.setAttribute("aria-busy", "true");
        retryButton.textContent = "Trying again...";
        Promise.resolve(options.retry()).finally(function () {
          if (!retryButton.isConnected) return;
          retryButton.disabled = false;
          retryButton.setAttribute("aria-busy", "false");
          retryButton.textContent = "Try Again";
        });
      });
    }
  }

  async function loadOwnerPassport(initial) {
    if (!canEditCurrentGolfer() || !profileState.editableGolfer) return;
    try {
      var ownerPassport = initial || await api("/passports/" + encodeURIComponent(profileState.editableGolfer.slug), {
        timeoutMs: PASSPORT_LOAD_TIMEOUT_MS
      });
      (ownerPassport.photos || []).forEach(function (photo) {
        photo.image_url = secureAssetUrl(photo.image_url);
      });
      if (!ownerPassport.owner) throw new Error("Access changed. Reload the passport.");
      renderEditControls();
      profileState.ownerEntries = ownerPassport;
      clearPassportError();
      renderPublicPassport(ownerPassport);
      setText(shareStatus, "");

      var fallbackPhotos = (ownerPassport.photos || []).filter(function (photo) {
        return !photo.signed_url && photo.image_url;
      });
      var photoResults = await Promise.allSettled(fallbackPhotos.map(async function (photo) {
        var response = await fetchWithTimeout(photo.image_url, { headers: authHeaders() }, PHOTO_LOAD_TIMEOUT_MS);
        if (!response.ok) throw new Error("Photo request failed");
        photo.image_url = URL.createObjectURL(await response.blob());
      }));
      if (fallbackPhotos.length) renderPublicPassport(ownerPassport);
      if (photoResults.some(function (result) { return result.status === "rejected"; })) {
        setText(shareStatus, "Passport loaded, but one or more photos could not be displayed. Refresh to retry them.");
      }
    } catch (error) {
      var details = passportLoadErrorDetails(error);
      var message = details.message + " Nothing was deleted.";
      setText(shareStatus, message);
      renderPassportError(message, {
        title: details.title,
        retry: details.retry ? loadOwnerPassport : null,
        preserveContent: Boolean(profileState.publicPassport)
      });
    }
  }

  async function loadPublicPassport() {
    if (!config || !document.body.classList.contains("profile-page")) return;
    if (profileState.passportLoadInFlight) return;
    var slug = currentPassportSlug();
    var params = new URLSearchParams(window.location.search);
    var shareToken = params.get("share") || "";
    var saved = params.get("saved");
    if (!slug && !shareToken && !saved) {
      renderPassportError("This public passport link is missing a golfer name.", {
        title: "Passport link incomplete"
      });
      return;
    }

    var endpoint = shareToken ? "/passports/share/" + encodeURIComponent(shareToken) :
      saved ? "/saved/" + encodeURIComponent(saved) :
      "/passports/" + encodeURIComponent(slug) + (previewMode ? "?preview=1" : "");
    profileState.passportLoadInFlight = true;
    try {
      var response = await fetchWithTimeout(
        config.passportApiBaseUrl + endpoint,
        (saved || previewMode) && profileState.session ? { headers: authHeaders() } : {},
        PASSPORT_LOAD_TIMEOUT_MS
      );
      if (!response.ok) {
        var responseError = new Error("Could not load live passport.");
        responseError.status = response.status;
        throw responseError;
      }
      var data = await response.json();
      clearPassportError();
      if (!visitorMode && profileState.me && !profileState.editableGolfer && data.golfer && data.golfer.slug) {
        var row = (profileState.me.golfers || []).find(function (item) {
          return item.golfers && item.golfers.slug === data.golfer.slug;
        });
        profileState.editableGolfer = row && row.golfers ? row.golfers : null;
        if (profileState.editableGolfer) {
          renderEditControls();
          await loadOwnerPassport();
          return;
        }
      }
      renderPublicPassport(profileState.ownerEntries || data);
    } catch (error) {
      var details = passportLoadErrorDetails(error);
      renderPassportError(details.message, {
        title: details.title,
        retry: details.retry ? loadPublicPassport : null
      });
    } finally {
      profileState.passportLoadInFlight = false;
    }
  }

  if (shareButton) {
    shareButton.addEventListener("click", function () {
      if (shareButton.disabled) return;
      var originalText = shareButton.textContent;
      shareButton.disabled = true;
      shareButton.setAttribute("aria-busy", "true");
      shareButton.textContent = profileState.editableGolfer &&
          profileState.editableGolfer.passport_mode !== "public"
        ? "Creating link..."
        : "Opening share...";
      setText(shareStatus, "Preparing a safe link...");
      shareCurrentPassport().catch(function (error) {
        setText(shareStatus, error.message);
      }).finally(function () {
        shareButton.disabled = false;
        shareButton.setAttribute("aria-busy", "false");
        shareButton.textContent = originalText;
      });
    });
  }

  document.addEventListener("click", function (event) {
    var stateButton = event.target.closest("[data-state-filter]");
    if (stateButton) {
      profileState.selectedState = stateButton.getAttribute("data-state-filter") || "";
      profileState.selectedCourseKey = "";
      renderCourseNavigation();
      updatePassportFilterUrl();
      return;
    }

    var courseButton = event.target.closest("[data-course-key]");
    if (courseButton) {
      profileState.selectedCourseKey = courseButton.getAttribute("data-course-key") || "";
      renderCourseNavigation();
      updatePassportFilterUrl();
      var matchingPosts = profileState.publicPassport ? (profileState.publicPassport.memories || []).filter(function (post) {
        return courseKey(post.courses || {}) === profileState.selectedCourseKey;
      }) : [];
      var target = matchingPosts.length === 1
        ? document.getElementById("post-" + matchingPosts[0].id)
        : document.getElementById("course-story-panel");
      if (matchingPosts.length === 1) window.Journal.go(target.id);
      else if (target) target.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }

    var editButton = event.target.closest("[data-edit-entry]");
    if (editButton) {
      openEntryEdit(editButton.getAttribute("data-edit-entry"));
      return;
    }

    var deleteButton = event.target.closest("[data-delete-entry]");
    if (deleteButton) {
      deleteEntry(deleteButton.getAttribute("data-delete-entry"));
      return;
    }

    var publishButton = event.target.closest("[data-publish-post]");
    if (publishButton) {
      changePostPublication(
        publishButton.getAttribute("data-publish-post"),
        publishButton.getAttribute("data-publish-action")
      );
      return;
    }

    var stampButton = event.target.closest(".memory-post-stamp.is-draggable");
    if (stampButton) {
      openStampControls(stampButton);
      return;
    }

    var photoEditButton = event.target.closest("[data-edit-photo]");
    if (photoEditButton) {
      openPhotoEdit(photoEditButton.getAttribute("data-edit-photo"));
      return;
    }

    var movePhotoButton = event.target.closest("[data-move-photo]");
    if (movePhotoButton) {
      makePhotoCover(movePhotoButton.getAttribute("data-move-photo")).catch(function (error) {
        alert("Could not reorder photos: " + error.message);
      });
      return;
    }

    var addPhotoBtn = event.target.closest("[data-add-photo]");
    if (addPhotoBtn) {
      openAddEntryPhoto(addPhotoBtn.getAttribute("data-add-photo"));
    }
  });

  document.addEventListener("error", function (event) {
    var failedImage = event.target;
    if (!failedImage || !failedImage.matches) return;
    if (failedImage.matches(".post-hero > img")) {
      failedImage.hidden = true;
      return;
    }
    if (failedImage.matches(".post-photo-strip img")) {
      var figure = failedImage.closest("figure");
      if (figure) figure.hidden = true;
    }
  }, true);

  function postStampModels(postId) {
    var saved = profileState.publicPassport && Array.isArray(profileState.publicPassport.stamps)
      ? profileState.publicPassport.stamps.filter(function (stamp) { return stamp.post_id === postId; })
      : [];
    if (saved.length) return saved.map(function (stamp) { return Object.assign({}, stamp); });
    var post = profileState.publicPassport && (profileState.publicPassport.memories || []).find(function (item) {
      return item.id === postId;
    });
    var entry = { kind: "memories", record: post || { id: postId, tags: [] } };
    return stampsForEntry(entry).map(function (stamp) {
      return Object.assign({ post_id: postId, stamp_type: "passport", is_visible: true }, stamp);
    });
  }

  async function saveStampModels(postId, stamps) {
    await api("/posts/" + postId + "/stamps", {
      method: "PUT",
      body: { stamps: stamps }
    });
    profileState.publicPassport.stamps = (profileState.publicPassport.stamps || [])
      .filter(function (stamp) { return stamp.post_id !== postId; }).concat(stamps);
  }

  function applyStampStyle(button, stamp) {
    button.style.left = stamp.x_percent + "%";
    button.style.top = stamp.y_percent + "%";
    button.style.setProperty("--stamp-scale", stamp.scale);
    button.style.setProperty("--stamp-rotation", stamp.rotation + "deg");
  }

  function openStampControls(button) {
    var postId = button.getAttribute("data-post-id");
    var index = Number(button.getAttribute("data-stamp-index") || 0);
    var stamps = postStampModels(postId);
    var stamp = stamps[index];
    if (!stamp) return;
    var article = button.closest(".memory-post");
    var old = article.querySelector(".stamp-controls");
    if (old) old.remove();
    var controls = document.createElement("div");
    controls.className = "stamp-controls";
    controls.innerHTML = '<label>Stamp size <input type="range" min="0.5" max="2" step="0.05" value="' +
      Number(stamp.scale || 1) + '"></label><label>Rotation <input type="range" min="-180" max="180" step="1" value="' +
      Number(stamp.rotation || 0) + '"></label><div class="stamp-stepper" aria-label="Move stamp">' +
      '<button type="button" data-dx="0" data-dy="-1" aria-label="Move stamp up">↑</button>' +
      '<button type="button" data-dx="-1" data-dy="0" aria-label="Move stamp left">←</button>' +
      '<button type="button" data-dx="1" data-dy="0" aria-label="Move stamp right">→</button>' +
      '<button type="button" data-dx="0" data-dy="1" aria-label="Move stamp down">↓</button></div>' +
      '<button type="button" data-stamp-done>Done</button>';
    var art = document.createElement("label");
    art.textContent = "Stamp design ";
    var designs = document.createElement("select");
    function designName(label) {
      var earned = earnedDesign(postId, label);
      return earned ? window.StateArt.names[earned] + " state stamp" : label;
    }
    designs.append(new Option(designName(stamp.label), stamp.label));
    Object.keys(STAMP_MAP).filter(function(label) { return label !== "new state"; }).forEach(function (label) {
      if (designName(label).toLowerCase() !== designName(stamp.label).toLowerCase()) designs.append(new Option(designName(label), label));
    });
    designs.onchange = function () {
      var label = designs.value;
      stamp.label = label;
      stamp.stamp_type = "custom";
      stamp.slug = STAMP_MAP[label.toLowerCase()] || "course-played";
      var earned = earnedDesign(postId, label);
      button.querySelector("img").src = earned ? window.StateArt.image(earned) : "/assets/stamps/" + stamp.slug + ".svg?v=2";
      button.querySelector("span").hidden = true;
      button.setAttribute("aria-label", "Move " + (earned ? window.StateArt.names[earned] : label) + " stamp");
    };
    art.appendChild(designs);
    controls.prepend(art);
    article.appendChild(controls);
    controls.scrollIntoView({block:"nearest"});
    var ranges = controls.querySelectorAll("input");
    ranges[0].addEventListener("input", function () {
      stamp.scale = Number(ranges[0].value);
      applyStampStyle(button, stamp);
    });
    ranges[1].addEventListener("input", function () {
      stamp.rotation = Number(ranges[1].value);
      applyStampStyle(button, stamp);
    });
    Array.from(controls.querySelectorAll("[data-dx]")).forEach(function (stepper) {
      stepper.addEventListener("click", function () {
        stamp.x_percent = Math.max(0, Math.min(100, Number(stamp.x_percent) + Number(stepper.getAttribute("data-dx"))));
        stamp.y_percent = Math.max(0, Math.min(100, Number(stamp.y_percent) + Number(stepper.getAttribute("data-dy"))));
        applyStampStyle(button, stamp);
      });
    });
    controls.querySelector("[data-stamp-done]").addEventListener("click", function () {
      saveStampModels(postId, stamps).then(function () { controls.remove(); }).catch(function () {
        controls.querySelector("[data-stamp-done]").textContent = "Retry save";
      });
    });
  }

  document.addEventListener("keydown", function (event) {
    var button = event.target.closest && event.target.closest(".memory-post-stamp.is-draggable");
    if (!button || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    var postId = button.getAttribute("data-post-id");
    var stamps = postStampModels(postId);
    var stamp = stamps[Number(button.getAttribute("data-stamp-index") || 0)];
    var step = event.shiftKey ? 5 : 1;
    if (event.key === "ArrowLeft") stamp.x_percent = Math.max(0, Number(stamp.x_percent) - step);
    if (event.key === "ArrowRight") stamp.x_percent = Math.min(100, Number(stamp.x_percent) + step);
    if (event.key === "ArrowUp") stamp.y_percent = Math.max(0, Number(stamp.y_percent) - step);
    if (event.key === "ArrowDown") stamp.y_percent = Math.min(100, Number(stamp.y_percent) + step);
    applyStampStyle(button, stamp);
    saveStampModels(postId, stamps);
  });

  document.addEventListener("pointerdown", function (event) {
    var button = event.target.closest && event.target.closest(".memory-post-stamp.is-draggable");
    if (!button) return;
    var hero = button.closest(".post-hero");
    var postId = button.getAttribute("data-post-id");
    var stamps = postStampModels(postId);
    var stamp = stamps[Number(button.getAttribute("data-stamp-index") || 0)];
    var dragged = false;
    button.setPointerCapture(event.pointerId);
    function move(moveEvent) {
      if (!dragged && Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY) < 5) return;
      dragged = true;
      var rect = hero.getBoundingClientRect();
      stamp.x_percent = Math.max(0, Math.min(100, (moveEvent.clientX - rect.left) / rect.width * 100));
      stamp.y_percent = Math.max(0, Math.min(100, (moveEvent.clientY - rect.top) / rect.height * 100));
      applyStampStyle(button, stamp);
    }
    function up() {
      button.removeEventListener("pointermove", move);
      button.removeEventListener("pointerup", up);
      button.removeEventListener("pointercancel", up);
      if (!dragged) return;
      button.addEventListener("click", function (e) { e.stopPropagation(); }, {once:true});
      saveStampModels(postId, stamps).catch(function () { setText(shareStatus, "Stamp position could not be saved."); });
    }
    button.addEventListener("pointermove", move);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
  });

  window.addEventListener("message", function (event) {
    if (event.origin !== location.origin || event.source !== document.querySelector(".profile-map-frame")?.contentWindow ||
      !event.data || event.data.source !== "jgp-map") return;
    if (event.data.clearState) {
      profileState.selectedState = "";
      profileState.selectedCourseKey = "";
      renderCourseNavigation();
      return;
    }
    if (event.data.state) {
      profileState.selectedState = normalizeStateCode(event.data.state);
      profileState.selectedCourseKey = "";
      renderCourseNavigation();
      return;
    }
    if (event.data.courseId) {
      profileState.selectedCourseKey = String(event.data.courseId);
      if (profileState.publicPassport) {
        var matchingCourse = collectCourses(profileState.publicPassport).find(function (course) {
          return courseKey(course) === profileState.selectedCourseKey;
        });
        if (matchingCourse) profileState.selectedState = normalizeStateCode(matchingCourse.state);
      }
    }
    renderCourseNavigation();
  });

  bindMapFrameBridge();
  if (window.JGP_SAMPLE) {
    renderPublicPassport(window.JGP_SAMPLE);
  } else {
    bindQuickAdd();
    bindProfilePhoto();
    loadProfileAuth();
  }
})();
