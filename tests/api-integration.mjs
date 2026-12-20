import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.API_URL || process.env.SUPABASE_URL;
const serviceKey = process.env.SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.ANON_KEY || process.env.SUPABASE_ANON_KEY;
assert(supabaseUrl && serviceKey && anonKey, "Local Supabase URL and keys are required");

const apiBase = `${supabaseUrl}/functions/v1/passport-api`;
const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const suffix = Date.now().toString(36);
const ownerEmail = `owner-${suffix}@example.test`;
const outsiderEmail = `outsider-${suffix}@example.test`;
const password = `Test-${suffix}-Passport!`;

async function createTestUser(email) {
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(created.error);
  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  assert.ifError(signedIn.error);
  return { id: created.data.user.id, token: signedIn.data.session.access_token, client };
}

async function request(path, { token, method = "GET", body } = {}) {
  const response = await fetch(apiBase + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return {
    status: response.status,
    body: await response.json().catch(() => ({}))
  };
}

const stampPreflight = await fetch(`${apiBase}/posts/test-post/stamps`, {
  method: "OPTIONS",
  headers: {
    Origin: "https://juniorgolfpassport.com",
    "Access-Control-Request-Method": "PUT",
    "Access-Control-Request-Headers": "authorization,content-type"
  }
});
assert.equal(stampPreflight.status, 200);
assert(
  (stampPreflight.headers.get("access-control-allow-methods") || "")
    .split(",")
    .map((method) => method.trim())
    .includes("PUT"),
  "CORS must allow the PUT method used to save post stamps"
);

let owner;
let outsider;
let golferId;
let photoStoragePath;
let rangeStoragePath;
let coverStoragePath;
const profilePhotoStoragePaths = [];
const courseIds = new Set();
const courseSourcePlaceIds = new Set();

try {
owner = await createTestUser(ownerEmail);
outsider = await createTestUser(outsiderEmail);
const golferInsert = await admin.from("golfers").insert({
  slug: `integration-${suffix}`,
  display_name: "Integration Golfer",
  headline: "Test passport",
  home_state: "Texas",
  visibility: "unlisted",
  passport_mode: "link_only"
}).select("id,slug").single();
assert.ifError(golferInsert.error);
golferId = golferInsert.data.id;
const membership = await admin.from("golfer_members").insert({
  golfer_id: golferInsert.data.id,
  user_id: owner.id,
  member_role: "owner"
});
assert.ifError(membership.error);

const passwordGate = await admin.from("profiles")
  .update({ must_change_password: true, role: "admin" })
  .eq("id", owner.id);
assert.ifError(passwordGate.error);
const gatedMe = await request("/me", { token: owner.token });
assert.equal(gatedMe.status, 200);
assert.equal(gatedMe.body.profile.must_change_password, true);
assert.deepEqual(gatedMe.body.golfers, []);
assert.equal((await request("/dashboard/golfers", { token: owner.token })).status, 403);
assert.equal((await request(`/dashboard/golfers/${golferInsert.data.id}/entries`, {
  token: owner.token
})).status, 403);

const legacyBypass = await request("/me/password-updated", {
  token: owner.token,
  method: "POST"
});
assert.equal(legacyBypass.status, 400);
const stillLocked = await admin.from("profiles")
  .select("must_change_password")
  .eq("id", owner.id)
  .single();
assert.ifError(stillLocked.error);
assert.equal(stillLocked.data.must_change_password, true);

const shortPassword = await request("/me/password", {
  token: owner.token,
  method: "POST",
  body: { password: "too-short" }
});
assert.equal(shortPassword.status, 400);

const updatedPassword = `Updated-${suffix}-Passport!`;
const changedPassword = await request("/me/password", {
  token: owner.token,
  method: "POST",
  body: { password: updatedPassword }
});
assert.equal(changedPassword.status, 200);
assert.equal(changedPassword.body.profile.must_change_password, false);
const readyClient = createClient(supabaseUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const readySignIn = await readyClient.auth.signInWithPassword({
  email: ownerEmail,
  password: updatedPassword
});
assert.ifError(readySignIn.error);
owner.client = readyClient;
owner.token = readySignIn.data.session.access_token;
const restoreOwnerRole = await admin.from("profiles").update({ role: "owner" }).eq("id", owner.id);
assert.ifError(restoreOwnerRole.error);

const googlePlaceId = `integration-Google-${suffix}-AbC`;
courseSourcePlaceIds.add(googlePlaceId);
const courseBody = {
  golfer_id: golferInsert.data.id,
  name: "Integration Golf Club",
  city: "Test City",
  state: "Texas",
  country: "United States",
  latitude: 32.1234567,
  longitude: -95.1234567,
  verification_status: "verified",
  verification_source: "google_places",
  source_place_id: `  ${googlePlaceId}  `
};
const firstCourse = await request("/courses", {
  token: owner.token,
  method: "POST",
  body: courseBody
});
assert.equal(firstCourse.status, 201);
courseIds.add(firstCourse.body.course.id);
assert.equal(firstCourse.body.course.source_place_id, googlePlaceId);

const reusedCourse = await request("/courses", {
  token: owner.token,
  method: "POST",
  body: { ...courseBody, name: "Client must not rename a shared course" }
});
assert.equal(reusedCourse.status, 201);
assert.equal(reusedCourse.body.course.id, firstCourse.body.course.id);
assert.equal(reusedCourse.body.course.name, "Integration Golf Club");

const databaseDuplicate = await admin.from("courses").insert({
  name: "Duplicate that the database must reject",
  verification_status: "verified",
  verification_source: "google_places",
  source_place_id: googlePlaceId
});
assert(databaseDuplicate.error, "The database must enforce one row per Google place ID");
assert.equal(databaseDuplicate.error.code, "23505");

const missingGoogleIdentity = await request("/courses", {
  token: owner.token,
  method: "POST",
  body: { ...courseBody, source_place_id: "" }
});
assert.equal(missingGoogleIdentity.status, 400);

const racedPlaceId = `integration-Google-race-${suffix}-XyZ`;
courseSourcePlaceIds.add(racedPlaceId);
const racedCourses = await Promise.all(Array.from({ length: 6 }, () => request("/courses", {
  token: owner.token,
  method: "POST",
  body: { ...courseBody, source_place_id: racedPlaceId, name: "Concurrent Golf Club" }
})));
for (const response of racedCourses) {
  if (response.body.course?.id) courseIds.add(response.body.course.id);
  assert.equal(response.status, 201);
}
assert.equal(new Set(racedCourses.map((response) => response.body.course.id)).size, 1);

const storedGoogleCourses = await admin.from("courses")
  .select("id,source_place_id")
  .in("source_place_id", [googlePlaceId, racedPlaceId]);
assert.ifError(storedGoogleCourses.error);
assert.equal(storedGoogleCourses.data.length, 2);

const postBody = {
  golfer_id: golferInsert.data.id,
  title: "Private first draft",
  played_on: "2026-07-30",
  story: "A safe public story once published.",
  private_note: "Never return this rough note.",
  tags: ["first birdie"],
  round: { score: 92, holes: 18, tees: "Forward" }
};

assert.equal((await request("/posts", { method: "POST", body: postBody })).status, 401);
assert.equal((await request("/posts", {
  token: outsider.token,
  method: "POST",
  body: postBody
})).status, 403);

const created = await request("/posts", { token: owner.token, method: "POST", body: postBody });
assert.equal(created.status, 201);
assert.equal(created.body.post.publication_status, "draft");
const postId = created.body.post.id;

photoStoragePath = `${golferInsert.data.id}/integration-${suffix}.png`;
const uploadedPhoto = await owner.client.storage.from("passport-photos").upload(
  photoStoragePath,
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  ),
  { contentType: "image/png", upsert: true }
);
assert.ifError(uploadedPhoto.error);
const photo = await request("/photos", {
  token: owner.token,
  method: "POST",
  body: {
    golfer_id: golferInsert.data.id,
    storage_path: photoStoragePath,
    linked_type: "memory",
    linked_id: postId,
    post_id: postId,
    is_cover: true,
    display_order: 0
  }
});
assert.equal(photo.status, 201);
assert.equal(typeof photo.body.photo.signed_url, "string");
assert.equal((await fetch(photo.body.photo.signed_url)).status, 200);
const patchedPhoto = await request(`/entries/photos/${photo.body.photo.id}`, {
  token: owner.token,
  method: "PATCH",
  body: { caption: "Caption-only update" }
});
assert.equal(patchedPhoto.status, 200);
assert.equal(patchedPhoto.body.entry.caption, "Caption-only update");
assert.equal(patchedPhoto.body.entry.linked_type, "memory");
assert.equal(patchedPhoto.body.entry.post_id, postId);
const storedPhoto = await admin.from("photos")
  .select("linked_type,linked_id,post_id,is_cover,display_order,visibility,is_approved")
  .eq("id", photo.body.photo.id)
  .single();
assert.ifError(storedPhoto.error);
assert.deepEqual(storedPhoto.data, {
  linked_type: "memory",
  linked_id: postId,
  post_id: postId,
  is_cover: true,
  display_order: 0,
  visibility: "private",
  is_approved: false
});
const protectedImage = await fetch(photo.body.photo.image_url, {
  headers: {
    Authorization: `Bearer ${owner.token}`,
    Origin: "https://juniorgolfpassport.com"
  }
});
assert.equal(protectedImage.status, 200);
assert.equal(protectedImage.headers.get("access-control-allow-origin"), "*");
assert.equal(protectedImage.headers.get("content-type"), "image/png");

const profileImageBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
const firstProfilePath = `${golferInsert.data.id}/profile/first-${suffix}.png`;
profilePhotoStoragePaths.push(firstProfilePath);
const firstProfileUpload = await owner.client.storage.from("passport-photos").upload(
  firstProfilePath,
  profileImageBytes,
  { contentType: "image/png", upsert: false }
);
assert.ifError(firstProfileUpload.error);
const firstProfile = await request(`/golfers/${golferInsert.data.id}/profile-photo`, {
  token: owner.token,
  method: "PUT",
  body: { storage_path: firstProfilePath, caption: "Profile photo", width: 1, height: 1 }
});
assert.equal(firstProfile.status, 200);
assert.equal(firstProfile.body.photo.linked_type, "golfer");
assert.equal((await fetch(firstProfile.body.photo.image_url)).status, 404);
assert.equal((await fetch(firstProfile.body.photo.image_url, {
  headers: { Authorization: `Bearer ${owner.token}` }
})).status, 200);

const secondProfilePath = `${golferInsert.data.id}/profile/second-${suffix}.png`;
profilePhotoStoragePaths.push(secondProfilePath);
const secondProfileUpload = await owner.client.storage.from("passport-photos").upload(
  secondProfilePath,
  profileImageBytes,
  { contentType: "image/png", upsert: false }
);
assert.ifError(secondProfileUpload.error);
const secondProfile = await request(`/golfers/${golferInsert.data.id}/profile-photo`, {
  token: owner.token,
  method: "PUT",
  body: { storage_path: secondProfilePath, caption: "Profile photo", width: 1, height: 1 }
});
assert.equal(secondProfile.status, 200);
assert.equal(secondProfile.body.photo.id, firstProfile.body.photo.id);
const storedProfiles = await admin.from("photos")
  .select("id,storage_path,linked_type,linked_id,post_id")
  .eq("golfer_id", golferInsert.data.id)
  .eq("linked_type", "golfer");
assert.ifError(storedProfiles.error);
assert.equal(storedProfiles.data.length, 1);
assert.deepEqual(storedProfiles.data[0], {
  id: firstProfile.body.photo.id,
  storage_path: secondProfilePath,
  linked_type: "golfer",
  linked_id: null,
  post_id: null
});
const removedProfileObject = await admin.storage.from("passport-photos").download(firstProfilePath);
assert(removedProfileObject.error, "The replaced profile image object must be removed");

assert.equal((await request(`/passports/${golferInsert.data.slug}`)).status, 404);
const ownerDrafts = await request(`/passports/${golferInsert.data.slug}`, { token: owner.token });
assert.equal(ownerDrafts.status, 200);
assert.equal(ownerDrafts.body.posts[0].private_note, "Never return this rough note.");
const ownerPhoto = ownerDrafts.body.photos.find((item) => item.id === photo.body.photo.id);
assert(ownerPhoto?.signed_url, "Owner passport should include a temporary direct photo URL");
assert.equal("storage_path" in ownerPhoto, false);
assert.equal((await fetch(ownerPhoto.signed_url)).status, 200);

const invalidStamp = await request(`/posts/${postId}/stamps`, {
  token: owner.token,
  method: "PUT",
  body: {
    stamps: [{
      stamp_type: "custom",
      label: "Invalid",
      x_percent: 101,
      y_percent: 20,
      scale: 1,
      rotation: 0
    }]
  }
});
assert.equal(invalidStamp.status, 400);

const validStamp = await request(`/posts/${postId}/stamps`, {
  token: owner.token,
  method: "PUT",
  body: {
    stamps: [{
      stamp_type: "achievement",
      label: "First birdie",
      x_percent: 70,
      y_percent: 75,
      scale: 1,
      rotation: -5
    }]
  }
});
assert.equal(validStamp.status, 200);

assert.equal((await request(`/posts/${postId}/publish`, {
  token: owner.token,
  method: "POST"
})).status, 200);

const hiddenPublishedPhoto = await request(`/entries/photos/${photo.body.photo.id}`, {
  token: owner.token,
  method: "PATCH",
  body: { visibility: "private", is_approved: false }
});
assert.equal(hiddenPublishedPhoto.status, 200);

const publicModeForMediaCheck = await admin.from("golfers")
  .update({ passport_mode: "public", visibility: "public" })
  .eq("id", golferInsert.data.id);
assert.ifError(publicModeForMediaCheck.error);
const hiddenPhotoAnonymous = await fetch(photo.body.photo.image_url);
assert.equal(hiddenPhotoAnonymous.status, 404);
const hiddenPhotoOwner = await fetch(photo.body.photo.image_url, {
  headers: { Authorization: `Bearer ${owner.token}` }
});
assert.equal(hiddenPhotoOwner.status, 200);
const linkOnlyModeForShareCheck = await admin.from("golfers")
  .update({ passport_mode: "link_only", visibility: "unlisted" })
  .eq("id", golferInsert.data.id);
assert.ifError(linkOnlyModeForShareCheck.error);

const linkedRound = await admin.from("rounds").select("id").eq("post_id", postId).single();
assert.ifError(linkedRound.error);
const hiddenRound = await admin.from("rounds")
  .update({ visibility: "private", is_approved: false })
  .eq("id", linkedRound.data.id);
assert.ifError(hiddenRound.error);
const hiddenAchievement = await admin.from("achievements").insert({
  golfer_id: golferInsert.data.id,
  post_id: postId,
  title: "Private achievement",
  visibility: "private",
  is_approved: false
});
assert.ifError(hiddenAchievement.error);
const hiddenTournament = await admin.from("tournaments").insert({
  golfer_id: golferInsert.data.id,
  post_id: postId,
  event_name: "Private tournament",
  visibility: "private",
  is_approved: false
});
assert.ifError(hiddenTournament.error);
const hiddenStamp = await admin.from("memory_stamps").insert({
  post_id: postId,
  stamp_type: "custom",
  label: "Private stamp",
  is_visible: false
});
assert.ifError(hiddenStamp.error);
const privateGoal = await request("/goals", {
  token: owner.token,
  method: "POST",
  body: {
    golfer_id: golferInsert.data.id,
    title: "Private practice goal",
    description: "Visible to the owner while it is still private.",
    visibility: "private",
    is_approved: false
  }
});
assert.equal(privateGoal.status, 201);

const ownerWithPrivateDetails = await request(`/passports/${golferInsert.data.slug}`, {
  token: owner.token
});
assert.equal(ownerWithPrivateDetails.status, 200);
assert.equal(ownerWithPrivateDetails.body.posts[0].achievements.length, 1);
assert.equal(ownerWithPrivateDetails.body.posts[0].tournament.event_name, "Private tournament");
assert.equal(ownerWithPrivateDetails.body.stamps.length, 2);
assert.equal(ownerWithPrivateDetails.body.goals.length, 1);
assert.equal(ownerWithPrivateDetails.body.goals[0].title, "Private practice goal");

const share = await request(`/passports/${golferInsert.data.id}/share-tokens`, {
  token: owner.token,
  method: "POST",
  body: { label: "Integration test" }
});
assert.equal(share.status, 201);
const shared = await request(`/passports/share/${share.body.share.token}`);
assert.equal(shared.status, 200);
const hiddenPhotoViaShare = await fetch(
  `${photo.body.photo.image_url}?share=${encodeURIComponent(share.body.share.token)}`
);
assert.equal(hiddenPhotoViaShare.status, 404);
assert.equal(shared.body.posts.length, 1);
assert.equal("private_note" in shared.body.posts[0], false);
assert.equal(shared.body.posts[0].round, null);
assert.equal(shared.body.posts[0].tournament, null);
assert.deepEqual(shared.body.posts[0].achievements, []);
assert.deepEqual(shared.body.achievements, []);
assert.deepEqual(shared.body.goals, []);
assert.equal(shared.body.stamps.length, 1);
assert.equal(shared.body.stamps[0].label, "First birdie");

const directMutation = await owner.client.from("memories")
  .update({ title: "Bypassed API" })
  .eq("id", postId);
assert(directMutation.error, "Authenticated PostgREST mutations must be revoked");
assert.equal(directMutation.error.code, "42501");

assert.equal((await request(
  `/passports/${golferInsert.data.id}/share-tokens/${share.body.share.id}/revoke`,
  { token: owner.token, method: "POST" }
)).status, 200);
assert.equal((await request(`/passports/share/${share.body.share.token}`)).status, 404);

const changed = await request(`/posts/${postId}`, {
  token: owner.token,
  method: "PATCH",
  body: { ...postBody, title: "Materially changed draft" }
});
assert.equal(changed.status, 200);
assert.equal(changed.body.post.publication_status, "draft");

const modeUpdate = await request(`/golfers/${golferInsert.data.id}`, {
  token: owner.token,
  method: "PATCH",
  body: {
    display_name: "Integration Golfer",
    headline: "Test passport",
    home_state: "Texas",
    passport_mode: "public"
  }
});
assert.equal(modeUpdate.status, 200);
const publicAfterChange = await request(`/passports/${golferInsert.data.slug}`);
assert.equal(publicAfterChange.status, 200);
assert.equal(publicAfterChange.body.posts.length, 0);

// Range days stay separate even when the full passport is public.
const day = await admin.from("range_days").insert({
  golfer_id: golferId, source_id: "test", played_on: "2026-01-01",
  report: { practice: "Test session" }, headline: "Test session", media: []
}).select("id").single();
assert.ifError(day.error);
const dayId = day.data.id;
rangeStoragePath = `${dayId}/quick_card.png`;
const rangeImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
assert.ifError((await admin.storage.from("range-days").upload(rangeStoragePath, rangeImage, {
  contentType: "image/png"
})).error);
assert.ifError((await admin.from("range_days").update({ media: ["quick_card.png"] }).eq("id", dayId)).error);
assert((await outsider.client.storage.from("range-days").download(rangeStoragePath)).error);
const dayLinks = `/range-days/${dayId}/links`;
const openDay = (body, token) => request("/range-days/review", { method: "POST", body, token });
const newLink = token => request(dayLinks, { method: "POST", token, body: { label: "Coach" } });
const profilePath = `/passports/${golferInsert.data.slug}`;
const linkedPassport = await request(`/passports/${golferId}/share-tokens`, {
  token: owner.token, method: "POST", body: {}
});
const passportToken = linkedPassport.body.share.token;
assert.equal("range_days" in (await request(profilePath)).body, false);
assert.equal("range_days" in (await request(`/passports/share/${passportToken}`)).body, false);
assert.equal((await request(profilePath, { token: owner.token })).body.range_days[0].id, dayId);
assert.equal((await openDay({ token: passportToken })).status, 404);
assert.equal((await openDay({ id: dayId })).status, 401);
assert.equal((await openDay({ id: dayId }, outsider.token)).status, 403);
assert.equal((await newLink(outsider.token)).status, 403);
assert.equal((await owner.client.from("range_days").select("*")).error.code, "42501");
assert.equal((await owner.client.from("range_links").select("*")).error.code, "42501");
const rangeLink = await newLink(owner.token);
assert.equal(rangeLink.status, 201);
const reviewToken = rangeLink.body.token;
const preview = await request(profilePath + "?preview=1", { token: owner.token });
assert.equal(preview.status, 200);
assert.equal(preview.body.owner, false);
assert.equal(preview.body.posts.length, 0);
assert.equal("range_days" in preview.body, false);
assert.equal((await request(`/posts/${postId}/course-photo`, {
  method: "POST", body: { share: passportToken }
})).status, 404);
assert.equal((await request("/saved")).status, 401);
assert.equal((await outsider.client.from("saved_shares").select("*")).error.code, "42501");
for (const [kind, token] of [["range", reviewToken], ["passport", passportToken], ["passport", passportToken]]) {
  const saved = await request("/saved", { method: "POST", token: outsider.token, body: { kind, token } });
  assert.equal(saved.status, 200);
}
const received = await request("/saved", { token: outsider.token });
assert.equal(received.status, 200);
assert.equal(received.body.saved.length, 2);
assert.equal(JSON.stringify(received.body).includes(passportToken), false);
const savedDay = received.body.saved.find(item => item.kind === "range").id;
const savedPassport = received.body.saved.find(item => item.kind === "passport").id;
const savedPath = "/saved/" + savedPassport;
assert.equal((await request(savedPath, { token: owner.token })).status, 404);
const savedView = (await request(savedPath, { token: outsider.token })).body;
assert.equal(savedView.owner, false);
assert.equal("range_days" in savedView, false);
assert.equal(savedView.posts.length, 0);
assert.equal((await openDay({ saved: savedPassport }, outsider.token)).status, 404);
assert.equal((await openDay({ saved: savedDay }, owner.token)).status, 404);
assert.equal((await openDay({ saved: savedDay }, outsider.token)).body.report.practice, "Test session");
assert.equal((await request(`/passports/${golferId}/share-tokens/${linkedPassport.body.share.id}/revoke`, {
  method: "POST", token: owner.token
})).status, 200);
assert.equal((await request(savedPath, { token: outsider.token })).status, 404);
assert.equal((await request(savedPath, { method: "DELETE", token: outsider.token })).status, 200);
assert.equal((await request(`/passports/share/${reviewToken}`)).status, 404);
const guestReview = await openDay({ token: reviewToken });
assert.equal(guestReview.body.report.practice, "Test session");
assert.deepEqual(Object.keys(guestReview.body).sort(), ["lifetime", "media", "report"]);
const card = await fetch(guestReview.body.media["quick_card.png"]);
assert.equal(card.status, 200);
assert.deepEqual(Buffer.from(await card.arrayBuffer()), rangeImage);
const editorReview = await openDay({ id: dayId }, owner.token);
assert.equal(editorReview.body.links[0].id, rangeLink.body.link.id);
assert.equal("token_hash" in editorReview.body.links[0], false);
const revoke = token => request(`${dayLinks}/${rangeLink.body.link.id}/revoke`, { method: "POST", token });
assert.equal((await revoke(outsider.token)).status, 403);
assert.equal((await revoke(owner.token)).status, 200);
assert.equal((await openDay({ token: reviewToken })).status, 404);
assert.equal((await openDay({ saved: savedDay }, outsider.token)).status, 404);
assert.deepEqual((await request("/saved", { token: outsider.token })).body.saved, []);
const expired = await newLink(owner.token);
assert.ifError((await admin.from("range_links").update({ expires_at: "2020-01-01" })
  .eq("id", expired.body.link.id)).error);
assert.equal((await openDay({ token: expired.body.token })).status, 404);

// Use a full state name and check that a private first visit cannot leak via the preview.
const courseId = firstCourse.body.course.id;
const visit = { golfer_id: golferId, course_id: courseId, title: "Test first visit",
  entry_type: "course_played", publication_status: "shared", tags: [] };
const visits = await admin.from("memories").insert([
  {...visit, played_on: "2025-03-01"},
  {...visit, played_on: "2025-02-01"},
  {...visit, played_on: "2025-01-01", publication_status: "draft"},
  {...visit, played_on: "2024-12-01", entry_type: "memory", tags: ["Practice lesson"]}
]).select("id,played_on");
assert.ifError(visits.error);
const expectedStamp = date => [{code:"TX", course_name:courseBody.name, played_on:date,
  post_id:visits.data.find(item => item.played_on === date).id}];
assert((await outsider.client.rpc("passport_state_stamps", {
  target_golfer:golferId, include_private:true
})).error);
coverStoragePath = "credited/" + courseId + ".png";
assert.ifError((await admin.storage.from("course-photos").upload(coverStoragePath, rangeImage, {
  contentType: "image/png"
})).error);
assert.ifError((await admin.from("course_covers").insert({
  course_id:courseId,storage_path:coverStoragePath,credit:"QA",source_url:"https://example.test/"
})).error);
assert((await owner.client.from("course_covers").select("*")).error);
assert((await outsider.client.storage.from("course-photos").download(coverStoragePath)).error);
const ownerStamps = await request(profilePath, {token:owner.token});
assert.deepEqual(ownerStamps.body.state_stamps, expectedStamp("2025-01-01"));
const visitorStamps = await request(profilePath + "?preview=1", {token:owner.token});
assert.deepEqual(visitorStamps.body.state_stamps, expectedStamp("2025-02-01"));
assert.equal(visitorStamps.body.course_covers.length, 1);
assert.equal(visitorStamps.body.course_covers[0].id, courseId);
assert.equal("storage_path" in visitorStamps.body.course_covers[0], false);
const signedCover = await fetch(visitorStamps.body.course_covers[0].url);
assert.equal(signedCover.status, 200);
assert.deepEqual(Buffer.from(await signedCover.arrayBuffer()), rangeImage);
assert.ifError((await admin.from("memories").update({publication_status:"draft"})
  .in("id",visits.data.map(item => item.id))).error);
const noSharedVisits = await request(profilePath + "?preview=1", {token:owner.token});
assert.deepEqual(noSharedVisits.body.course_covers, []);
assert.deepEqual(noSharedVisits.body.state_stamps, []);

console.log("API integration contract passed.");
} finally {
  if (coverStoragePath) await admin.storage.from("course-photos").remove([coverStoragePath]);
  if (rangeStoragePath) await admin.storage.from("range-days").remove([rangeStoragePath]);
  if (photoStoragePath) {
    await admin.storage.from("passport-photos").remove([photoStoragePath]);
  }
  if (profilePhotoStoragePaths.length) {
    await admin.storage.from("passport-photos").remove(profilePhotoStoragePaths);
  }
  if (golferId) await admin.from("golfers").delete().eq("id", golferId);
  if (courseIds.size) await admin.from("courses").delete().in("id", [...courseIds]);
  if (courseSourcePlaceIds.size) {
    await admin.from("courses").delete().in("source_place_id", [...courseSourcePlaceIds]);
  }
  if (owner?.id) await admin.auth.admin.deleteUser(owner.id);
  if (outsider?.id) await admin.auth.admin.deleteUser(outsider.id);
}
