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
  return { id: created.data.user.id, token: signedIn.data.session.access_token };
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
const uploadedPhoto = await admin.storage.from("passport-photos").upload(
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
const protectedImage = await fetch(photo.body.photo.image_url, {
  headers: {
    Authorization: `Bearer ${owner.token}`,
    Origin: "https://juniorgolfpassport.com"
  }
});
assert.equal(protectedImage.status, 200);
assert.equal(protectedImage.headers.get("access-control-allow-origin"), "*");
assert.equal(protectedImage.headers.get("content-type"), "image/png");

assert.equal((await request(`/passports/${golferInsert.data.slug}`)).status, 404);
const ownerDrafts = await request(`/passports/${golferInsert.data.slug}`, { token: owner.token });
assert.equal(ownerDrafts.status, 200);
assert.equal(ownerDrafts.body.posts[0].private_note, "Never return this rough note.");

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

const share = await request(`/passports/${golferInsert.data.id}/share-tokens`, {
  token: owner.token,
  method: "POST",
  body: { label: "Integration test" }
});
assert.equal(share.status, 201);
const shared = await request(`/passports/share/${share.body.share.token}`);
assert.equal(shared.status, 200);
assert.equal(shared.body.posts.length, 1);
assert.equal("private_note" in shared.body.posts[0], false);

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

console.log("API integration contract passed.");
} finally {
  if (photoStoragePath) {
    await admin.storage.from("passport-photos").remove([photoStoragePath]);
  }
  if (golferId) await admin.from("golfers").delete().eq("id", golferId);
  if (owner?.id) await admin.auth.admin.deleteUser(owner.id);
  if (outsider?.id) await admin.auth.admin.deleteUser(outsider.id);
}
