import { expect, test } from "@playwright/test";

const apiOrigin = "https://znstslovujtpmydnrcxf.functions.supabase.co";
const golfer = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "kara",
  display_name: "Kara Walker",
  headline: "Junior golfer",
  bio: "A parent-managed golf scrapbook.",
  home_state: "Texas",
  passport_mode: "link_only"
};
const course = {
  id: "00000000-0000-4000-8000-000000000010",
  name: "Grand Bear Golf Club",
  city: "Saucier",
  state: "Mississippi",
  country: "United States",
  latitude: 30.63,
  longitude: -89.14,
  verification_status: "verified"
};
const furryCreekCourse = {
  id: "00000000-0000-4000-8000-000000000011",
  name: "Furry Creek Golf & Country Club",
  city: "Furry Creek",
  state: "British Columbia",
  country: "Canada",
  latitude: 49.583,
  longitude: -123.218,
  verification_status: "verified"
};
const posts = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Grand Bear memory",
    story: "A shared golf memory.",
    played_on: "2026-06-01",
    entry_type: "course_played",
    tags: ["new state"],
    publication_status: "shared",
    published_at: "2026-06-02T00:00:00Z",
    course,
    round: { score: 91, holes: 18, tees: "Forward" },
    achievements: []
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    title: "Return to Grand Bear",
    story: "Another day at the same course.",
    played_on: "2026-07-01",
    entry_type: "round",
    tags: [],
    publication_status: "shared",
    published_at: "2026-07-02T00:00:00Z",
    course,
    round: { score: 88, holes: 18, tees: "Forward" },
    achievements: []
  }
];
const furryCreekPost = {
  id: "00000000-0000-4000-8000-000000000103",
  title: "First international round at Furry Creek",
  story: "A mountain round in British Columbia.",
  played_on: "2026-07-23",
  entry_type: "course_played",
  tags: ["new state"],
  publication_status: "shared",
  published_at: "2026-07-24T00:00:00Z",
  course: furryCreekCourse,
  round: { holes: 18, tees: "Forward" },
  achievements: []
};

function bundle(owner = false, options = {}) {
  const bundlePosts = options.posts || posts;
  return {
    golfer,
    owner,
    range_days: owner ? [{ id: "test-day", played_on: "2026-01-01", headline: "Training session" }] : [],
    posts: bundlePosts,
    course_covers: options.covers || [],
    photos: options.photos || [],
    achievements: [],
    goals: [],
    stamps: [{
      id: "00000000-0000-4000-8000-000000000201",
      post_id: bundlePosts[0].id,
      stamp_type: "passport",
      label: "Mississippi passport stamp",
      x_percent: 82,
      y_percent: 18,
      scale: 1,
      rotation: -8,
      layer_order: 0,
      is_visible: true
    }]
  };
}

async function mockApi(page, options = {}) {
  let failedFirstStamp = false;
  let failedFirstPublicPassport = false;
  let failedFirstMe = false;
  await page.route(`${apiOrigin}/**`, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/passport-api/, "");
    if (/^\/media\/photos\/[^/]+$/.test(path)) {
      const mediaRequestHeaders = route.request().headers();
      if (
        options.requireMediaAuth &&
        (!mediaRequestHeaders.authorization || !mediaRequestHeaders.apikey)
      ) {
        return route.fulfill({ status: 404, json: { error: "Photo not found" } });
      }
      if (options.onMediaRequest) options.onMediaRequest(mediaRequestHeaders);
      if (options.failMediaRequest) return route.abort("failed");
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64"
        )
      });
    }
    if (path === "/passports/share/valid-share-token") {
      return route.fulfill({ json: bundle(false, options) });
    }
    if (path === "/passports/kara") {
      if (options.owner) return route.fulfill({ json: bundle(!url.searchParams.has("preview"), options) });
      return route.fulfill({ status: 404, json: { error: "Passport not found" } });
    }
    if (path === "/passports/public-golfer") {
      if (options.failFirstPublicPassport && !failedFirstPublicPassport) {
        failedFirstPublicPassport = true;
        return route.fulfill({ status: 503, json: { error: "Service unavailable" } });
      }
      return route.fulfill({
        json: { ...bundle(false, options), golfer: { ...golfer, slug: "public-golfer", passport_mode: "public" } }
      });
    }
    if (path === "/passports/private-golfer") {
      return route.fulfill({ status: 404, json: { error: "Passport not found" } });
    }
    if (path === "/me" && route.request().method() === "GET") {
      if (options.onMeRequest) options.onMeRequest();
      if (options.meDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.meDelayMs));
      }
      if (options.failFirstMe && !failedFirstMe) {
        failedFirstMe = true;
        return route.fulfill({ status: 503, json: { error: "Account details are temporarily unavailable." } });
      }
      return route.fulfill({
        json: {
          profile: {
            id: "00000000-0000-4000-8000-000000000301",
            role: options.admin ? "admin" : "owner",
            has_ai_access: Boolean(options.ai),
            must_change_password: false,
            display_name: options.profileName || "Parent"
          },
          golfers: options.owner ? [{ member_role: "owner", golfers: golfer }] : []
        }
      });
    }
    if (path === "/me/password" && route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (options.onPasswordUpdate) options.onPasswordUpdate(body);
      return route.fulfill({ json: { updated: true } });
    }
    if (path === "/features") {
      return route.fulfill({ json: { built_in_ai_configured: Boolean(options.ai) } });
    }
    if (path === "/ai/draft-entry" && options.ai) {
      if (options.aiDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.aiDelayMs));
      }
      if (options.aiFailure) {
        return route.fulfill({ status: 502, json: { error: "AI drafting is temporarily unavailable." } });
      }
      return route.fulfill({
        json: {
          draft: {
            title: "AI-polished memory",
            story: "A polished story awaiting owner review.",
            course: { name: "Grand Bear Golf Club", city: "Saucier", state: "Mississippi" },
            tags: ["personal best"]
          }
        }
      });
    }
    if (path === "/courses/lookup") return route.fulfill({ status: 404, json: { error: "No match" } });
    if (path === "/courses" && route.request().method() === "POST") {
      if (options.onCourseCreate) options.onCourseCreate();
      return route.fulfill({ status: 201, json: { course: { id: course.id } } });
    }
    if (path === "/posts" && route.request().method() === "POST") {
      if (options.onPostCreate) options.onPostCreate();
      return route.fulfill({ status: 201, json: { post: { id: posts[0].id, publication_status: "draft" } } });
    }
    if (/^\/posts\/[^/]+$/.test(path) && route.request().method() === "PATCH") {
      if (options.onPostUpdate) options.onPostUpdate();
      return route.fulfill({ json: { post: { id: posts[0].id, publication_status: "draft" } } });
    }
    if (path === "/photos" && route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (options.onPhotoMutation) options.onPhotoMutation("create", body);
      return route.fulfill({ status: 201, json: { photo: { id: "new-photo" } } });
    }
    if (/^\/golfers\/[^/]+\/profile-photo$/.test(path) && route.request().method() === "PUT") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (options.onProfilePhotoReplace) options.onProfilePhotoReplace(body);
      return route.fulfill({
        json: {
          photo: {
            id: "new-profile-photo",
            linked_type: "golfer",
            caption: "Profile photo",
            image_url: `${apiOrigin}/media/photos/new-profile-photo`,
            width: body.width,
            height: body.height
          }
        }
      });
    }
    if (/^\/passports\/[^/]+\/share-tokens$/.test(path) && route.request().method() === "GET") {
      if (options.onShareList) options.onShareList();
      return route.fulfill({ json: { shares: options.shares || [] } });
    }
    if (/^\/passports\/[^/]+\/share-tokens$/.test(path) && route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (options.onShareCreate) options.onShareCreate(body);
      return route.fulfill({
        status: 201,
        json: { share: { url: "https://juniorgolfpassport.com/passport/?share=generated-private-token" } }
      });
    }
    if (/^\/posts\/[^/]+\/unpublish$/.test(path) && route.request().method() === "POST") {
      return route.fulfill({ json: { post: { publication_status: "draft" } } });
    }
    if (/^\/entries\/photos\/[^/]+$/.test(path) && route.request().method() === "DELETE") {
      if (options.onPhotoMutation) options.onPhotoMutation("delete");
      return route.fulfill({ json: { deleted: true } });
    }
    if (/^\/entries\/photos\/[^/]+$/.test(path) && route.request().method() === "PATCH") {
      const body = JSON.parse(route.request().postData() || "{}");
      if (options.onPhotoMutation) options.onPhotoMutation("update", body);
      return route.fulfill({ json: { photo: body } });
    }
    if (/^\/posts\/[^/]+\/stamps$/.test(path) && route.request().method() === "PUT") {
      if (options.onStampAttempt) options.onStampAttempt();
      if (options.failFirstStamp && !failedFirstStamp) {
        failedFirstStamp = true;
        return route.abort("failed");
      }
      if (options.onStampSave) options.onStampSave(JSON.parse(route.request().postData() || "{}"));
      return route.fulfill({ json: JSON.parse(route.request().postData() || "{}") });
    }
    return route.fulfill({ status: 404, json: { error: "Not mocked" } });
  });
}

async function installSession(page) {
  await page.addInitScript(() => {
    localStorage.setItem("sb-znstslovujtpmydnrcxf-auth-token", JSON.stringify({
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      expires_in: 3600,
      token_type: "bearer",
      user: {
        id: "00000000-0000-4000-8000-000000000301",
        aud: "authenticated",
        role: "authenticated",
        email: "parent@example.test"
      }
    }));
  });
}

test("anonymous direct visit cannot discover a link-only passport", async ({ page }) => {
  await mockApi(page);
  await page.goto("/Kara/");
  await expect(page.getByText("Passport unavailable")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Kara Walker");
  await expect(page.locator("[data-passport-nav]")).toHaveCount(4);
  for (const link of await page.locator("[data-passport-nav]").all()) {
    await expect(link).toBeHidden();
  }
  await expect(page.locator("#share-button")).toBeHidden();
  await expect(page.locator("#edit-mode-bar")).toBeHidden();
  await expect(page.locator("#quick-add-open")).toBeHidden();
  await expect(page.locator("#profile-owner-form")).toBeHidden();
});

test("valid share link shows shared posts without owner controls", async ({ page }) => {
  await mockApi(page);
  await page.goto("/Kara/?share=valid-share-token");
  await expect(page.getByRole("heading", { name: "Grand Bear memory" })).toBeVisible();
  await expect(page.getByText("Private rough note")).toHaveCount(0);
  await expect(page.locator("#profile-edit-open")).toBeHidden();
  await expect(page.locator("#training")).toBeHidden();
  await expect(page.locator(".memory-post-stamp").first()).toBeVisible();
});

test("a verified British Columbia course renders and can be selected on the map", async ({ page }) => {
  await mockApi(page, { posts: [posts[0], furryCreekPost] });
  await page.goto("/Kara/?share=valid-share-token");

  await page.locator('a[href="#courses"]').click();
  const map = page.frameLocator(".profile-map-frame");
  const furryCreekPin = map.locator('.pin[data-course-id="00000000-0000-4000-8000-000000000011"]');
  const grandBearPin = map.locator('.pin[data-course-id="00000000-0000-4000-8000-000000000010"]');
  await expect(furryCreekPin).toHaveCount(1);
  await expect(furryCreekPin).toHaveAttribute("data-region", "BC");
  await expect(furryCreekPin).toHaveAttribute("transform", /translate\(\d+(?:\.\d+)? \d+(?:\.\d+)?\)/);
  await expect(grandBearPin).toHaveCount(1);
  await expect(grandBearPin).toHaveAttribute("data-region", "MS");
  await expect(grandBearPin).toHaveAttribute("transform", /translate\(\d+(?:\.\d+)? \d+(?:\.\d+)?\)/);
  await expect(map.locator("#canadaInsetSummary")).toHaveText("1 province · 1 course");

  await furryCreekPin.click();
  await expect(furryCreekPin).toHaveClass(/is-selected/);
  await expect(page.locator(".course-card-grid article.is-selected h3")).toHaveText("Furry Creek Golf & Country Club");
  await expect(page.locator("#course-story-panel")).toContainText("British Columbia");

  await grandBearPin.click();
  await expect(grandBearPin).toHaveClass(/is-selected/);
  await expect(page.locator(".course-card-grid article.is-selected h3")).toHaveText("Grand Bear Golf Club");
});

test("public course filter is URL-addressable and keeps the chronological feed", async ({ page }) => {
  await mockApi(page);
  await page.goto("/passport/?golfer=public-golfer");
  await expect(page.locator(".scrapbook-feed .memory-post")).toHaveCount(2);
  await page.locator('a[href="#courses"]').click();
  await page.locator("[data-course-key]").first().click();
  await expect(page).toHaveURL(/course=/);
  await expect(page.locator(".scrapbook-feed .memory-post")).toHaveCount(2);
  await expect(page.locator(".course-date-links a")).toHaveCount(2);
});

test("a transient passport outage shows a retry and recovers in place", async ({ page }) => {
  await mockApi(page, { failFirstPublicPassport: true });
  await page.goto("/passport/?golfer=public-golfer");
  await expect(page.getByRole("heading", { name: "The passport service is temporarily unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try Again" })).toBeVisible();
  await page.getByRole("button", { name: "Try Again" }).click();
  await expect(page.getByRole("heading", { name: "Grand Bear memory" })).toBeVisible();
  await expect(page.locator("#passport-load-error")).toHaveCount(0);
});

test("one-post course selection opens that post directly", async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.scrollIntoView = function () {
      window.__jgpScrolledTo = this.id;
    };
  });
  await mockApi(page, { posts: [posts[0]] });
  await page.goto("/passport/?golfer=public-golfer");
  await page.locator('a[href="#courses"]').click();
  await page.locator("[data-course-key]").first().click();
  await expect.poll(() => page.evaluate(() => window.__jgpScrolledTo)).toBe(`post-${posts[0].id}`);
});

test("member sees owner controls and complete editor; profile photo opens controls", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true });
  await page.goto("/Kara/");
  await expect(page.locator("#edit-mode-bar")).toBeVisible();
  await page.locator("#switch-name").click();
  await expect(page.locator("#profile-edit-open")).toBeVisible();
  await expect(page.locator("#profile-sign-out")).toBeVisible();
  await page.locator("#switch-name").click();
  await page.locator('a[href="#practice"]').click();
  await expect(page.locator("#range-day-list a")).toBeVisible();
  await expect(page.locator("#range-day-list a")).toHaveAttribute("href", "/training/?session=test-day");
  await page.locator("#profile-photo-button").click();
  await expect(page.locator("#profile-owner-form")).toBeVisible();
  await page.locator("#profile-photo-modal-close").click();
  await page.locator("#quick-add-open").click();
  await expect(page.locator("#quick-add-photo")).toHaveAttribute("multiple", "");
  await expect(page.locator("#quick-review-score")).toBeAttached();
  await expect(page.locator("#quick-review-event")).toBeAttached();
});

test("profile photo replacement stays in the authenticated owner flow", async ({ page }) => {
  await installSession(page);
  let replacementBody = null;
  await mockApi(page, {
    owner: true,
    onProfilePhotoReplace: (body) => { replacementBody = body; }
  });
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/storage/v1/object/**", (route) =>
    route.fulfill({ status: 200, json: { Key: "test/profile.jpg" } })
  );
  await page.goto("/Kara/");
  await page.locator("#profile-photo-input").setInputFiles({
    name: "profile.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await expect.poll(() => replacementBody).not.toBeNull();
  expect(replacementBody.storage_path).toMatch(new RegExp(`^${golfer.id}/profile/`));
  expect(replacementBody).toMatchObject({ caption: "Profile photo", width: 1, height: 1 });
  await expect(page.locator("#share-status")).toHaveText("Profile photo updated.");
  await expect(page.locator("#profile-photo-button")).toHaveClass(/has-image/);
});

test("a link-only owner creates one expiring share link and reuses it", async ({ page }) => {
  await installSession(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value) => { window.__copiedPassportUrl = value; } }
    });
  });
  const shareRequests = [];
  await mockApi(page, {
    owner: true,
    onShareCreate: (body) => shareRequests.push(body)
  });
  await page.goto("/Kara/");
  await page.locator('a[href="#shared"]').click();
  const share = page.locator("#share-button");
  await expect(share).toHaveText("Create Share Link");
  await share.click();
  await expect(page.locator("#share-status")).toHaveText("Private 30-day share link copied.");
  await expect.poll(() => page.evaluate(() => window.__copiedPassportUrl)).toContain("generated-private-token");
  expect(shareRequests).toHaveLength(1);
  expect(shareRequests[0].label).toBe("Passport share link");
  expect(shareRequests[0].expires_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await share.click();
  await expect.poll(() => shareRequests.length).toBe(1);
});

test("authenticated photo downloads include the Supabase API key", async ({ page }) => {
  await installSession(page);
  let mediaHeaders = null;
  await mockApi(page, {
    owner: true,
    requireMediaAuth: true,
    photos: [{
      id: "authenticated-photo",
      post_id: posts[0].id,
      linked_type: "memory",
      image_url: `${apiOrigin.replace("https:", "http:")}/media/photos/authenticated-photo`,
      caption: "Authenticated photo",
      is_cover: true,
      display_order: 0
    }],
    onMediaRequest: (headers) => { mediaHeaders = headers; }
  });
  await page.goto("/Kara/");
  await expect.poll(() => mediaHeaders?.apikey).toBeTruthy();
  expect(mediaHeaders.authorization).toBe("Bearer test-access-token");
  const images = page.locator('.post-hero img[src^="blob:"]');
  await expect(images).toHaveCount(2);
  await expect(images.first()).toBeVisible();
  await expect(images.last()).toBeVisible();
});

test("temporary direct photo URLs skip the authenticated media proxy and load lazily", async ({ page }) => {
  await installSession(page);
  let mediaRequests = 0;
  await mockApi(page, {
    owner: true,
    photos: [{
      id: "signed-photo",
      post_id: posts[0].id,
      linked_type: "memory",
      image_url: `${apiOrigin}/media/photos/signed-photo`,
      signed_url: "/assets/junior-golf-hero.jpg",
      caption: "Direct signed photo",
      is_cover: true,
      display_order: 0,
      width: 1737,
      height: 906
    }],
    onMediaRequest: () => { mediaRequests += 1; }
  });
  await page.goto("/Kara/");
  const photo = page.locator(".post-hero img").first();
  await expect(photo).toHaveAttribute("src", "/assets/junior-golf-hero.jpg");
  await expect(photo).toHaveAttribute("loading", "lazy");
  await expect(photo).toHaveAttribute("decoding", "async");
  await expect(photo).toHaveAttribute("width", "1737");
  await expect.poll(() => mediaRequests).toBe(0);
});

test("a failed owner photo download cannot hide the passport or disable section navigation", async ({ page }) => {
  await installSession(page);
  await mockApi(page, {
    owner: true,
    failMediaRequest: true,
    photos: [{
      id: "unavailable-photo",
      post_id: posts[0].id,
      linked_type: "memory",
      image_url: `${apiOrigin}/media/photos/unavailable-photo`,
      caption: "Unavailable photo",
      is_cover: true,
      display_order: 0
    }]
  });
  await page.goto("/Kara/");
  await page.locator('a[href="#courses"]').click();
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator("#course-history")).toBeVisible();
  await page.locator('.journal-tabs a[href="#posts"]').click();
  await expect(page.locator(".scrapbook-feed")).toContainText("A shared golf memory.");
  await expect(page.locator(".post-hero-placeholder").first()).toBeVisible();
  await expect(page.locator(".post-hero > img").first()).toBeHidden();
  await expect(page.locator("#share-status")).toContainText("Passport loaded");

  const resumeLink = page.locator('.journal-bottom a[href="#milestones"]');
  await expect(resumeLink).toHaveCount(1);
  await resumeLink.click();
  await expect(page).toHaveURL(/#milestones$/);
  await expect(page.locator("#resume")).toBeVisible();
});

test("admin without membership gets no internal editing surface", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { admin: true });
  await page.goto("/Kara/");
  await expect(page.getByText("Passport unavailable")).toBeVisible();
  await expect(page.locator("#quick-add-open")).toBeHidden();
});

test("private passport stays unavailable without owner membership", async ({ page }) => {
  await mockApi(page);
  await page.goto("/passport/?golfer=private-golfer");
  await expect(page.getByText("Passport unavailable")).toBeVisible();
  await expect(page.locator("#quick-add-open")).toBeHidden();
});

test("built-in AI only fills the owner review and finished preview", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true, ai: true, aiDelayMs: 500 });
  await page.goto("/Kara/");
  await page.locator("#quick-add-open").click();
  await page.locator("#quick-add-note").fill("A rough note for AI.");
  await page.locator("#quick-draft-ai").click();
  await expect(page.locator("#quick-draft-ai")).toBeDisabled();
  await expect(page.locator("#quick-draft-ai")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#quick-draft-ai")).toHaveText("Drafting with AI...");
  await expect(page.locator("#quick-compose-status")).toContainText("AI request sent");
  await expect(page.locator("#quick-review-title")).toHaveValue("AI-polished memory");
  await expect(page.locator("#quick-finished-preview")).toContainText("A polished story awaiting owner review.");
  await expect(page.locator("#quick-review-publication")).toHaveValue("draft");
  await expect(page.locator("#quick-draft-ai")).toBeEnabled();
  await expect(page.locator("#quick-draft-ai")).toHaveAttribute("aria-busy", "false");
});

test("AI drafting failure stays visible and allows a retry", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true, ai: true, aiDelayMs: 250, aiFailure: true });
  await page.goto("/Kara/");
  await page.locator("#quick-add-open").click();
  await page.locator("#quick-add-note").fill("A rough note for AI.");
  await page.locator("#quick-draft-ai").click();
  await expect(page.locator("#quick-compose-status")).toContainText("AI drafting is temporarily unavailable.");
  await expect(page.locator("#quick-compose-status")).toHaveAttribute("data-state", "error");
  await expect(page.locator("#quick-draft-ai")).toBeEnabled();
  await expect(page.locator("#quick-add-note")).toHaveValue("A rough note for AI.");
});

test("photo input is re-encoded to JPEG before storage upload", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true });
  let uploadBody = "";
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/storage/v1/object/**", async (route) => {
    uploadBody = route.request().postDataBuffer()?.toString("latin1") || "";
    await route.fulfill({ status: 200, json: { Key: "test/photo.jpg" } });
  });
  await page.goto("/Kara/");
  await page.locator("#quick-add-open").click();
  await page.locator("#quick-add-note").fill("A memory with a photo.");
  await page.locator("#quick-add-photo").setInputFiles({
    name: "camera.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await page.locator("#quick-save-manual").click();
  await expect(page.locator("#quick-review-panel")).toBeVisible();
  await page.locator("#quick-save-review").click();
  await expect.poll(() => uploadBody).toContain("Content-Type: image/jpeg");
  expect(uploadBody).toContain('filename="camera.jpg"');
});

test("a failed final save resumes without duplicating the course, post, or photo", async ({ page }) => {
  await installSession(page);
  const calls = { courses: 0, posts: 0, updates: 0, photos: 0, stamps: 0 };
  await mockApi(page, {
    owner: true,
    failFirstStamp: true,
    onCourseCreate: () => { calls.courses += 1; },
    onPostCreate: () => { calls.posts += 1; },
    onPostUpdate: () => { calls.updates += 1; },
    onPhotoMutation: (action) => { if (action === "create") calls.photos += 1; },
    onStampAttempt: () => { calls.stamps += 1; }
  });
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/storage/v1/object/**", (route) =>
    route.fulfill({ status: 200, json: { Key: "test/retry.jpg" } })
  );
  await page.goto("/Kara/");
  await page.locator("#quick-add-open").click();
  await page.locator("#quick-add-course").fill("Retry Golf Club, Retry City, TX");
  await page.locator("#quick-add-note").fill("A save that resumes after the final request is interrupted.");
  await page.locator("#quick-add-photo").setInputFiles({
    name: "retry.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await page.locator("#quick-save-manual").click();
  await page.locator("#quick-save-review").click();
  await expect(page.locator("#quick-add-status")).toContainText("Tap the save button again to resume");
  await page.locator("#quick-save-review").click();
  await expect(page.locator("#quick-add-status")).toHaveText("Draft saved privately.");
  expect(calls).toEqual({ courses: 1, posts: 1, updates: 1, photos: 1, stamps: 2 });
});

test("keyboard movement persists percentage-based stamp coordinates", async ({ page }) => {
  await installSession(page);
  let saved = null;
  await mockApi(page, { owner: true, onStampSave: (body) => { saved = body; } });
  await page.goto("/Kara/");
  const stamp = page.locator(".memory-post-stamp.is-draggable").first();
  await stamp.focus();
  await stamp.press("ArrowRight");
  await expect.poll(() => saved?.stamps?.[0]?.x_percent).toBe(83);
  await expect(stamp).toHaveAttribute("aria-label", /stamp/i);
});

test("owner can replace a photo and the old photo is deleted", async ({ page }) => {
  await installSession(page);
  const mutations = [];
  await mockApi(page, {
    owner: true,
    photos: [{
      id: "old-photo",
      post_id: posts[0].id,
      linked_type: "memory",
      image_url: "/assets/junior-golf-hero.png",
      caption: "Old photo",
      is_cover: true,
      display_order: 0
    }],
    onPhotoMutation: (action, body) => mutations.push({ action, body })
  });
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/storage/v1/object/**", (route) =>
    route.fulfill({ status: 200, json: { Key: "test/replacement.jpg" } })
  );
  await page.goto("/Kara/");
  await page.getByRole("button", { name: "Edit Photo" }).first().click();
  await page.locator("#quick-photo-edit-file").setInputFiles({
    name: "replacement.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await page.locator("#quick-photo-edit-save").click();
  await expect.poll(() => mutations.map((item) => item.action)).toEqual(["create", "delete"]);
  expect(mutations[0].body).toMatchObject({
    linked_type: "memory",
    linked_id: posts[0].id,
    post_id: posts[0].id,
    is_cover: true,
    display_order: 0
  });
});

test("adding a photo uses singular linkage and preserves post ordering metadata", async ({ page }) => {
  await installSession(page);
  let createdPhoto = null;
  await mockApi(page, {
    owner: true,
    onPhotoMutation: (action, body) => {
      if (action === "create") createdPhoto = body;
    }
  });
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/storage/v1/object/**", (route) =>
    route.fulfill({ status: 200, json: { Key: "test/added.jpg", path: "test/added.jpg" } })
  );
  await page.goto("/Kara/");
  await page.getByRole("button", { name: "+ Add Photo" }).first().click();
  await page.locator("#quick-photo-edit-file").setInputFiles({
    name: "added.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await page.locator("#quick-photo-edit-save").click();
  await expect.poll(() => createdPhoto).not.toBeNull();
  expect(createdPhoto).toMatchObject({
    linked_type: "memory",
    linked_id: posts[0].id,
    post_id: posts[0].id,
    is_cover: true,
    display_order: 0
  });
});

test("caption-only photo edits retain linkage, cover, and order", async ({ page }) => {
  await installSession(page);
  let updatedPhoto = null;
  await mockApi(page, {
    owner: true,
    photos: [{
      id: "caption-photo",
      post_id: posts[0].id,
      linked_type: "memory",
      linked_id: posts[0].id,
      image_url: "/assets/junior-golf-hero.png",
      caption: "Old caption",
      is_cover: true,
      display_order: 2
    }],
    onPhotoMutation: (action, body) => {
      if (action === "update") updatedPhoto = body;
    }
  });
  await page.goto("/Kara/");
  await page.getByRole("button", { name: "Edit Photo" }).first().click();
  await page.locator("#quick-photo-edit-caption").fill("Updated caption");
  await page.locator("#quick-photo-edit-save").click();
  await expect.poll(() => updatedPhoto).not.toBeNull();
  expect(updatedPhoto).toMatchObject({
    caption: "Updated caption",
    linked_type: "memory",
    linked_id: posts[0].id,
    post_id: posts[0].id,
    is_cover: true,
    display_order: 2
  });
});

test("landing page is visual, concise, and keeps its passport preview above the mobile fold", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const preview = page.locator('a[href="/sample/"]');
  await expect(preview).toBeVisible();
  const previewBox = await preview.boundingBox();
  expect(previewBox.y).toBeLessThan(844);
  await expect(page.locator(".atlas > img")).toBeVisible();
  await expect(page.locator("#stamp-preview img")).toHaveCount(3);
  await expect(page.locator(".badges img")).toHaveCount(3);
  expect(await page.locator("main").evaluate((node) => node.innerText.trim().split(/\s+/).length)).toBeLessThan(220);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    await page.evaluate(() => document.documentElement.clientWidth)
  );
});

test("phone sample links a lesson and a course to the scrapbook without signing in", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/sample/");
  await expect(page.locator("#post-creek")).toBeVisible();
  await expect(page.locator(".profile-map-frame")).not.toHaveAttribute("src");
  await page.locator('.journal-tabs a[href="#practice"]').click();
  await page.locator("#lesson-list a").click();
  await expect(page.locator("#post-lesson")).toBeVisible();
  await page.locator("#post-lesson .story-link").click();
  await expect(page).toHaveURL(/#post-creek$/);
  await page.locator('a[href="#courses"]').click();
  await page.locator(".course-card-grid article").filter({ hasText: "Pine Hollow" }).getByRole("button").click();
  await page.locator(".course-date-links a").first().click();
  await expect(page.locator(".memory-post")).toHaveCount(2);
  await page.locator("#filter-info button").click();
  await expect(page.locator(".memory-post")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("signed-in entry opens the only passport and preview stays read-only", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true });
  await page.goto("/account/?open=1");
  await expect(page.locator("#quick-add-open")).toBeVisible();
  await expect(page).toHaveURL(/\/Kara\/$/);
  await page.locator('a[href="#shared"]').click();
  await page.locator("#preview-link").click();
  await expect(page.locator("#audience")).toHaveText("Visitor preview");
  await expect(page.locator("#training")).toBeHidden();
  await expect(page.locator("#quick-add-open")).toBeHidden();
  await page.locator("#back-to-owner").click();
  await expect(page.locator("#share-button")).toBeVisible();
});

test("a shared link always uses the visitor view and signed-in readers can save it", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true });
  let bookmark;
  await page.route(apiOrigin + "/passport-api/saved", async route => {
    bookmark = route.request().postDataJSON();
    return route.fulfill({json:{saved:true}});
  });
  await page.goto("/passport/?share=valid-share-token");
  await page.locator("#save-shared").click();
  await expect(page.locator("#save-shared")).toHaveText("Saved ✓");
  expect(bookmark).toEqual({kind:"passport",token:"valid-share-token"});
  await expect(page.locator("#quick-add-open")).toBeHidden();
  await expect(page.locator("#training")).toBeHidden();
});

test("Google course photo fallback carries attribution, loads on view and excludes family covers", async ({ page }) => {
  await mockApi(page, { posts: [posts[0],furryCreekPost],
    photos: [{id:"family",post_id:posts[0].id,signed_url:"/sample/green.svg"}] });
  const requested = [];
  await page.route(apiOrigin + "/passport-api/posts/*/course-photo", async route => {
    requested.push(route.request().url());
    return route.fulfill({ json: {
      url:"https://images.example.test/golf.jpg", source:"https://maps.google.com/",
      authors:[{ displayName:"Credit to photographer",uri:"https://maps.google.com/author" }]
    } });
  });
  await page.route("https://images.example.test/golf.jpg", route => route.fulfill({path:"assets/junior-golf-hero.jpg"}));
  await page.goto("/passport/?golfer=public-golfer#courses");
  await expect(page.locator("#courses")).toBeVisible();
  expect(requested).toHaveLength(0);
  await page.locator('.journal-tabs a[href="#posts"]').click();
  await page.locator(".memory-post").last().scrollIntoViewIfNeeded();
  await expect(page.locator(".photo-credit")).toContainText("Google Maps");
  await expect(page.locator(".photo-credit")).toContainText("Credit to photographer");
  expect(requested).toHaveLength(1);
  expect(requested[0]).toContain(furryCreekPost.id);
});

test("a photo from a previous shared visit is credited and needs no Google request", async ({ page }) => {
  await mockApi(page, { photos: [{id:"family",post_id:posts[0].id,signed_url:"/sample/green.svg"}] });
  await page.goto("/passport/?share=valid-share-token");
  await expect(page.locator(".memory-post").last().locator(".photo-credit")).toContainText("Another visit");
  await expect(page.locator(".post-hero[data-course-photo]")).toHaveCount(0);
});

test("all 50 state stamps open on a phone and only the first visit earns one", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/sample/");
  await expect(page.locator("#post-turtle .post-coin")).toHaveCount(1);
  await expect(page.locator("#post-creek .post-coin")).toHaveCount(0);
  await page.locator("#stamp-summary").click();
  await expect(page.locator("#stamp-total")).toHaveText("3 / 50");
  await page.locator("#more-states summary").click();
  const images = page.locator("#all-states img");
  await expect(images).toHaveCount(50);
  expect(await images.evaluateAll(async imgs => {
    await Promise.all(imgs.map(i => i.decode()));
    return new Set(imgs.map(i => i.src)).size;
  })).toBe(50);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.locator('#all-states [data-state-coin="AK"]').click();
  await expect(page.locator("#coin-memory")).toBeHidden();
  await page.locator("#coin-prev").click();
  await expect(page.locator("#coin-name")).toHaveText("Alabama");
  await page.locator(".coin-close").click();
  await page.locator('#earned-states [data-state-coin="TX"]').click();
  await expect(page.locator("#coin-course")).toContainText("Pine Hollow");
  await page.locator("#coin-memory").click();
  await expect(page).toHaveURL(/#post-turtle$/);
  await expect(page.locator("#post-turtle")).toBeVisible();
});

test("covered courses skip Google, keep credits and let family photos lead", async ({ page }) => {
  const url = "https://images.example.test/course.jpg";
  const source = "https://example.test/photographer";
  const license = "https://creativecommons.org/licenses/by/2.0/";
  await mockApi(page, { posts: [...posts,furryCreekPost],
    photos: [{id:"family",post_id:posts[0].id,signed_url:"/sample/green.svg"}],
    covers: [course,furryCreekCourse].map(c => ({ id:c.id, url, source, license, credit:"Course photographer" })) });
  await page.route(url, route => route.fulfill({ path:"assets/junior-golf-hero.jpg" }));
  await page.goto("/passport/?share=valid-share-token");
  await expect(page.locator("#stamp-total")).toHaveText("1 / 50");
  await expect(page.locator(".post-hero[data-course-photo]")).toHaveCount(0);
  await expect(page.locator("#post-" + posts[0].id + " .post-hero > img")).toHaveAttribute("src", "/sample/green.svg");
  const second = page.locator("#post-" + posts[1].id);
  await expect(second.locator(".post-hero > img")).toHaveAttribute("src", url);
  await expect(second.getByText("Course photographer")).toHaveAttribute("href", source);
  await expect(second.getByText("CC BY 2.0")).toHaveAttribute("href", license);
  await page.locator('a[href="#courses"]').click();
  await expect(page.locator(".course-thumbnail")).toHaveCount(2);
  await expect(page.locator(".course-card-grid .cover-credit")).toHaveCount(2);
});

test("selecting a saved course reuses its record and skips the Places request", async ({ page }) => {
  await installSession(page);
  let lookups = 0, creates = 0;
  await mockApi(page, { owner: true, onCourseCreate: () => { creates++; } });
  page.on("request", req => { if (req.url().endsWith("/courses/lookup")) lookups++; });
  await page.goto("/Kara/");
  await page.locator("#quick-add-open").click();
  const saved = page.locator("#saved-courses option");
  await expect(saved).toHaveCount(1);
  await page.locator("#quick-add-course").fill(await saved.getAttribute("value"));
  await page.locator("#quick-add-note").fill("Back for nine holes.");
  await page.locator("#quick-save-manual").click();
  const pending = page.waitForRequest(req => req.url().endsWith("/posts") && req.method() === "POST");
  await page.locator("#quick-save-review").click();
  expect((await pending).postDataJSON().course_id).toBe(course.id);
  expect(creates + lookups).toBe(0);
});

test("a new practice note starts private, previews illustrated stamps and saves a lesson", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true });
  await page.goto("/Kara/#practice");
  await page.locator("#add-lesson").click();
  await page.locator("#quick-add-note").fill("Balance at the top");
  await page.locator("#quick-save-manual").click();
  await expect(page.locator("#lesson-choice")).toBeChecked();
  await expect(page.locator("#quick-review-publication")).toHaveValue("draft");
  await page.locator('#quick-ribbon-suggestions input[value="sand crab"]').check();
  await expect(page.locator('#quick-finished-preview img[src*="bunker.svg"]')).toBeVisible();
  const pending = page.waitForRequest(request => request.url().endsWith("/posts") && request.method() === "POST");
  await page.locator("#quick-save-review").click();
  expect((await pending).postDataJSON().tags).toEqual(["sand crab","Practice lesson"]);
});

test("account password changes use the authenticated API route", async ({ page }) => {
  await installSession(page);
  let passwordBody = null;
  await mockApi(page, {
    owner: true,
    onPasswordUpdate: (body) => { passwordBody = body; }
  });
  await page.goto("/account/");
  await expect(page.locator("#account-app")).toBeVisible();
  await page.locator("#account-settings-panel > summary").click();
  await page.locator("#settings-password").fill("A-secure-new-password");
  await page.locator("#settings-save").click();
  await expect.poll(() => passwordBody).toEqual({ password: "A-secure-new-password" });
});

test("account dashboard keeps advanced controls quiet until requested", async ({ page }) => {
  await installSession(page);
  let shareListRequests = 0;
  await mockApi(page, {
    owner: true,
    onShareList: () => { shareListRequests += 1; }
  });
  await page.goto("/account/");

  await expect(page.locator("#account-app")).toBeVisible();
  await expect(page.locator(".account-passport")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /Open Passport/ })).toBeVisible();
  await expect(page.locator("#account-app .button.primary")).toHaveCount(1);
  await expect(page.locator("[data-sharing]")).not.toHaveAttribute("open", "");
  await expect(page.locator("#account-create-panel")).not.toHaveAttribute("open", "");
  await expect(page.locator("#account-settings-panel")).not.toHaveAttribute("open", "");
  expect(shareListRequests).toBe(0);

  await page.locator("[data-sharing] > summary").click();
  await expect.poll(() => shareListRequests).toBe(1);
  await expect(page.locator("[data-shares]")).toContainText("No active share links");
});

test("account waits for private data before revealing the dashboard", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true, meDelayMs: 350 });
  await page.goto("/account/");

  await expect(page.locator("#account-state")).toBeVisible();
  await expect(page.locator("#account-state-title")).toHaveText("Opening your passports");
  await expect(page.locator("#account-app")).toBeHidden();
  await expect(page.locator("#account-app")).toBeVisible();
});

test("account load failure offers a clean retry instead of an empty dashboard", async ({ page }) => {
  await installSession(page);
  await mockApi(page, { owner: true, failFirstMe: true });
  await page.goto("/account/");

  await expect(page.locator("#account-state-title")).toHaveText("We couldn't open your account");
  await expect(page.locator("#account-retry")).toBeVisible();
  await expect(page.locator("#account-app")).toBeHidden();
  await page.locator("#account-retry").click();
  await expect(page.locator("#account-app")).toBeVisible();
});

test("account entry has one clear sign-in mode and a deliberate create mode", async ({ page }) => {
  await mockApi(page);
  await page.goto("/account/");
  await expect(page.locator("#account-sign-in")).toBeVisible();
  await expect(page.locator("#account-sign-up")).toBeHidden();
  await expect(page.locator("#account-create-fields")).toBeHidden();
  await expect(page.locator("#account-magic")).toBeVisible();

  await page.locator("#account-mode-toggle").click();
  await expect(page.locator("#account-sign-in")).toBeHidden();
  await expect(page.locator("#account-sign-up")).toBeVisible();
  await expect(page.locator("#account-create-fields")).toBeVisible();
  await expect(page.locator("#account-auth-heading")).toHaveText("Create a private passport account");
});

test("account sign-in rejects protocol-relative return URLs", async ({ page }) => {
  await mockApi(page);
  await page.route("https://znstslovujtpmydnrcxf.supabase.co/auth/v1/token**", (route) =>
    route.fulfill({
      status: 200,
      json: {
        access_token: "signed-in-access-token",
        refresh_token: "signed-in-refresh-token",
        expires_in: 3600,
        token_type: "bearer",
        user: {
          id: "00000000-0000-4000-8000-000000000301",
          aud: "authenticated",
          role: "authenticated",
          email: "parent@example.test"
        }
      }
    })
  );
  await page.goto("/account/?return=//evil.example/steal");
  await page.locator("#account-email").fill("parent@example.test");
  await page.locator("#account-password").fill("password");
  await page.locator("#account-sign-in").click();
  await expect(page.locator("#account-app")).toBeVisible();
  expect(new URL(page.url()).origin).toBe("http://127.0.0.1:4173");
  await expect(page).toHaveURL(/\/account\//);
});

test("golfer directory retry is exclusive and renders untrusted names as text", async ({ page }) => {
  let attempts = 0;
  await page.route(`${apiOrigin}/passport-api/passports`, (route) => {
    attempts += 1;
    if (attempts === 1) {
      return route.fulfill({ status: 503, json: { error: "Unavailable" } });
    }
    return route.fulfill({
      json: {
        golfers: [{
          slug: "safe-golfer",
          display_name: '<img src=x onerror="window.__directoryXss=true">',
          home_state: "Texas"
        }]
      }
    });
  });
  await page.goto("/golfers/");
  await expect(page.locator("#golfer-error")).toBeVisible();
  await expect(page.locator("#golfer-empty-state")).toBeHidden();
  await expect(page.locator("#golfer-search-status")).toBeHidden();
  await page.locator("#golfer-retry").click();
  await expect(page.locator("[data-golfer-card]")).toContainText("<img src=x");
  await expect(page.locator("[data-golfer-card] img")).toHaveCount(0);
  await expect(page.locator("#golfer-error")).toBeHidden();
  expect(await page.evaluate(() => window.__directoryXss)).toBeUndefined();
});

test("dashboard route returns to the account surface", async ({ page }) => {
  await page.goto("/dashboard/");
  await expect(page).toHaveURL(/\/account\//);
});
