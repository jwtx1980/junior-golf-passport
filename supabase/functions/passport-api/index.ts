import { createClient } from "npm:@supabase/supabase-js@2.106.2";
import {
  requestApiBase as requestApiBaseFromUrl,
  safeAchievement,
  safeCourse,
  safeGoal,
  safeGolfer,
  safePhoto,
  safePost,
  safeRound,
  safeStamp,
  safeTournament,
} from "./privacy.ts";
import { normalizeAiQuestions, normalizeAiTags } from "./draft.ts";

type ApiUser = {
  id: string;
  email?: string | null;
};

type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  role: "admin" | "owner" | "viewer";
  has_ai_access: boolean;
  must_change_password: boolean;
};

type CourseLookupCandidate = {
  name: string;
  formatted_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  source_place_id: string | null;
  verification_status: "verified";
  verification_source: "google_places";
};

const passportEntrySchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "entry_type",
    "title",
    "course",
    "round",
    "achievement",
    "tournament",
    "story",
    "tags",
    "visibility",
    "course_lookup_query",
    "confidence",
    "questions",
  ],
  properties: {
    entry_type: {
      type: "string",
      enum: ["course_played", "round", "achievement", "tournament", "memory"],
    },
    title: { type: "string" },
    course: {
      type: "object",
      additionalProperties: false,
      required: ["name", "city", "state", "country"],
      properties: {
        name: { type: ["string", "null"] },
        city: { type: ["string", "null"] },
        state: { type: ["string", "null"] },
        country: { type: ["string", "null"] },
      },
    },
    round: {
      type: "object",
      additionalProperties: false,
      required: ["played_on", "score", "holes", "highlight"],
      properties: {
        played_on: { type: ["string", "null"] },
        score: { type: ["number", "null"] },
        holes: { type: ["number", "null"] },
        highlight: { type: ["string", "null"] },
      },
    },
    achievement: {
      type: "object",
      additionalProperties: false,
      required: ["type", "value"],
      properties: {
        type: { type: ["string", "null"] },
        value: { type: ["string", "null"] },
      },
    },
    tournament: {
      type: "object",
      additionalProperties: false,
      required: ["name", "division", "finish"],
      properties: {
        name: { type: ["string", "null"] },
        division: { type: ["string", "null"] },
        finish: { type: ["string", "null"] },
      },
    },
    story: { type: "string" },
    tags: {
      type: "array",
      items: { type: "string" },
    },
    visibility: {
      type: "string",
      enum: ["public", "unlisted", "private"],
    },
    course_lookup_query: {
      type: ["string", "null"],
    },
    confidence: {
      type: "string",
      enum: ["high", "medium", "low"],
    },
    questions: {
      type: "array",
      items: { type: "string" },
    },
  },
};

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

const photoBucket = "passport-photos";

class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function optionalEnv(name: string) {
  return Deno.env.get(name) || "";
}

function requestApiBase(req: Request) {
  const configured = optionalEnv("JGP_API_BASE_URL").replace(/\/+$/, "");
  if (configured) return configured;
  const supabaseUrl = (
    optionalEnv("JGP_SUPABASE_URL") || optionalEnv("SUPABASE_URL")
  ).replace(/\/+$/, "");
  if (supabaseUrl) return `${supabaseUrl}/functions/v1/passport-api`;
  return requestApiBaseFromUrl(req.url);
}

function env(name: string) {
  const value = optionalEnv(name);
  if (!value) throw new ApiError(500, `Missing ${name}`);
  return value;
}

function aiDailyLimit() {
  const configured = Number(optionalEnv("JGP_AI_DAILY_LIMIT"));
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 25;
}

function utcDayStartIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    .toISOString();
}

function adminClient() {
  return createClient(
    optionalEnv("JGP_SUPABASE_URL") || env("SUPABASE_URL"),
    optionalEnv("JGP_SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false },
    },
  );
}

function jsonResponse(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}

async function readJson(req: Request) {
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (declaredLength > 262_144) throw new ApiError(413, "Request body is too large");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "Invalid JSON request");
  }
  if (JSON.stringify(body).length > 262_144) throw new ApiError(413, "Request body is too large");
  return body && typeof body === "object" ? body as Record<string, unknown> : {};
}

async function requireUser(req: Request): Promise<ApiUser> {
  const auth = req.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new ApiError(401, "Missing user token");

  const { data, error } = await adminClient().auth.getUser(match[1]);
  if (error || !data.user) {
    throw new ApiError(401, error?.message || "Invalid user token");
  }

  return { id: data.user.id, email: data.user.email };
}

async function requireProfile(user: ApiUser): Promise<Profile> {
  const { data, error } = await adminClient()
    .from("profiles")
    .select("id,email,display_name,role,has_ai_access,must_change_password")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw new ApiError(500, error.message);
  if (!data) throw new ApiError(403, "Profile not found");
  return data as Profile;
}

async function requireReadyUser(req: Request): Promise<{ user: ApiUser; profile: Profile }> {
  const user = await requireUser(req);
  const profile = await requireProfile(user);
  if (profile.must_change_password) {
    throw new ApiError(403, "Update the temporary password before editing this passport");
  }
  return { user, profile };
}

async function requireEditableGolfer(userId: string, golferId: string) {
  const { data: profile, error: profileError } = await adminClient()
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) throw new ApiError(500, profileError.message);
  if (profile?.role === "admin") return;

  const { data, error } = await adminClient()
    .from("golfer_members")
    .select("member_role")
    .eq("golfer_id", golferId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new ApiError(500, error.message);
  const role = data?.member_role;
  if (!data || !["owner", "editor"].includes(String(role))) {
    throw new ApiError(403, "You do not have access to edit this golfer");
  }
}

function cleanString(value: unknown, fallback = "") {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > 10_000) throw new ApiError(400, "Text field is too long");
  return text || fallback;
}

function cleanNullableString(value: unknown) {
  const text = cleanString(value);
  return text || null;
}

function limitedString(value: unknown, max: number, field: string, fallback = "") {
  const text = cleanString(value, fallback);
  if (text.length > max) throw new ApiError(400, `${field} must be ${max} characters or fewer`);
  return text;
}

function limitedNullableString(value: unknown, max: number, field: string) {
  return limitedString(value, max, field) || null;
}

function cleanDate(value: unknown) {
  const text = cleanString(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function cleanNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function cleanBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function cleanVisibility(value: unknown) {
  const text = cleanString(value, "private");
  return ["public", "unlisted", "private"].includes(text) ? text : "private";
}

function cleanPassportMode(value: unknown) {
  const text = cleanString(value, "private").replace("-", "_");
  return ["public", "link_only", "private"].includes(text) ? text : "private";
}

function cleanPublicationStatus(value: unknown) {
  return cleanString(value) === "shared" ? "shared" : "draft";
}

function cleanEntryType(value: unknown) {
  const text = cleanString(value, "memory");
  return ["course_played", "round", "achievement", "tournament", "memory"].includes(text)
    ? text
    : "memory";
}

function cleanLinkedType(value: unknown) {
  const text = cleanString(value);
  return ["round", "memory", "achievement", "tournament", "golfer"].includes(text) ? text : null;
}

function cleanEntryKind(value: unknown) {
  const text = cleanString(value);
  return ["rounds", "memories", "achievements", "tournaments", "photos", "goals"].includes(text)
    ? text
    : "";
}

function cleanCourseVerificationStatus(value: unknown) {
  const text = cleanString(value, "manual");
  return ["manual", "ai_suggested", "verified", "needs_review"].includes(text) ? text : "manual";
}

function cleanCourseVerificationSource(value: unknown) {
  const text = cleanString(value, "manual_admin");
  return ["google_places", "manual_admin", "imported", "unknown"].includes(text)
    ? text
    : "manual_admin";
}

function cleanGoalStatus(value: unknown) {
  const text = cleanString(value, "active");
  return ["active", "paused", "completed"].includes(text) ? text : "active";
}

function stringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => limitedString(item, 64, "Tag")).filter(Boolean).slice(0, 12);
}

function addressComponent(place: Record<string, unknown>, type: string) {
  const components = Array.isArray(place.addressComponents) ? place.addressComponents : [];
  for (const component of components) {
    if (!component || typeof component !== "object") continue;
    const row = component as Record<string, unknown>;
    const types = Array.isArray(row.types) ? row.types : [];
    if (types.includes(type)) return cleanNullableString(row.longText);
  }
  return null;
}

function normalizePlaceCandidate(place: Record<string, unknown>): CourseLookupCandidate {
  const displayName = place.displayName && typeof place.displayName === "object"
    ? cleanString((place.displayName as Record<string, unknown>).text)
    : "";
  const location = place.location && typeof place.location === "object"
    ? place.location as Record<string, unknown>
    : {};
  const state = addressComponent(place, "administrative_area_level_1");
  return {
    name: displayName || cleanString(place.formattedAddress),
    formatted_address: cleanNullableString(place.formattedAddress),
    city: addressComponent(place, "locality") ||
      addressComponent(place, "postal_town") ||
      addressComponent(place, "administrative_area_level_2"),
    state,
    country: addressComponent(place, "country") || "United States",
    latitude: cleanNumber(location.latitude),
    longitude: cleanNumber(location.longitude),
    source_place_id: cleanNullableString(place.id),
    verification_status: "verified",
    verification_source: "google_places",
  };
}

function googleKey() {
  return (optionalEnv("GOOGLE_PLACES_API_KEY") || optionalEnv("GOOGLE_MAPS_API_KEY")).trim();
}

function googlePlacesErrorMessage(message: string) {
  if (/leaked|compromised|revoked/i.test(message)) {
    return "Google has revoked the course lookup key. Contact support.";
  }
  if (/billing/i.test(message)) {
    return "Google course lookup is unavailable due to provider billing.";
  }
  if (/places\.googleapis\.com|Places API \(New\)|disabled|not been used/i.test(message)) {
    return "Google Places key is saved, but Places API (New) is not enabled for that Google Cloud project yet. Enable places.googleapis.com in Google Cloud, wait a few minutes, then try Find Course again.";
  }
  if (/API key|permission|referer|referrer|credential|denied/i.test(message)) {
    return "Google denied Places access. Check project billing, Places API (New) and the server key restrictions. Manual entry still works.";
  }
  return "Course lookup failed";
}

function clientFacingSignedUrl(value: string | undefined, req: Request) {
  if (!value) return null;
  try {
    const signed = new URL(value);
    const publicOrigin = new URL(requestApiBase(req));
    const internalHostname = signed.hostname === "kong" ||
      signed.hostname.startsWith("supabase_kong_");
    if (internalHostname) {
      signed.protocol = publicOrigin.protocol;
      signed.host = publicOrigin.host;
    }
    return signed.toString();
  } catch (_error) {
    return value;
  }
}

async function addSignedPhotoUrls<T extends Record<string, unknown>>(
  photos: T[],
  req: Request,
  expiresIn = 60 * 60,
) {
  if (!photos.length) return [];

  const paths = [...new Set(photos.map((row) => cleanString(row.storage_path)).filter(Boolean))];
  const signed = new Map<string, string | null>();
  if (paths.length) {
    const { data } = await adminClient().storage.from(photoBucket).createSignedUrls(
      paths,
      expiresIn,
    );
    for (const item of data || []) {
      if (item.path) signed.set(item.path, clientFacingSignedUrl(item.signedUrl ?? undefined, req));
    }
  }
  return photos.map((photo) => ({
    ...photo,
    signed_url: signed.get(cleanString(photo.storage_path)) || null,
  }));
}

async function handleMe(req: Request) {
  const user = await requireUser(req);
  const profile = await requireProfile(user);
  return jsonResponse(200, {
    user,
    profile,
    golfers: profile.must_change_password ? [] : await dashboardGolfers(user.id, profile),
  });
}

function validatedPassword(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "A new password is required");
  }
  if (value.length < 12) {
    throw new ApiError(400, "Password must be at least 12 characters");
  }
  if (value.length > 128) {
    throw new ApiError(400, "Password must be 128 characters or fewer");
  }
  return value;
}

async function handleUpdatePassword(req: Request) {
  const user = await requireUser(req);
  await requireProfile(user);
  const body = await readJson(req);
  const password = validatedPassword(body.password);

  const { error: authError } = await adminClient().auth.admin.updateUserById(user.id, {
    password,
  });
  if (authError) throw new ApiError(400, authError.message || "Password could not be updated");

  const { data, error } = await adminClient()
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", user.id)
    .select("id,email,display_name,role,has_ai_access,must_change_password")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { profile: data });
}

async function handleUpdateMe(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const displayName = limitedString(body.display_name, 80, "Golfer name");
  if (!displayName) throw new ApiError(400, "Display name is required");

  const { data, error } = await adminClient()
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", user.id)
    .select("id,email,display_name,role,has_ai_access,must_change_password")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { profile: data });
}

function handleFeatures() {
  return jsonResponse(200, {
    built_in_ai_configured: Boolean(optionalEnv("OPENAI_API_KEY")),
    built_in_ai_daily_limit: aiDailyLimit(),
    course_lookup_configured: Boolean(
      optionalEnv("GOOGLE_PLACES_API_KEY") || optionalEnv("GOOGLE_MAPS_API_KEY"),
    ),
  });
}

async function handlePublicGolfer(req: Request, slug: string) {
  return handlePassportBySlug(req, slug);
}

async function handleDashboardGolfers(req: Request) {
  const { user, profile } = await requireReadyUser(req);
  return jsonResponse(200, { golfers: await dashboardGolfers(user.id, profile) });
}

async function dashboardGolfers(userId: string, profile: Profile) {
  if (profile.role === "admin") {
    const { data, error } = await adminClient()
      .from("golfers")
      .select("id,slug,display_name,headline,bio,home_state,visibility,passport_mode")
      .order("display_name", { ascending: true });

    if (error) throw new ApiError(500, error.message);
    return (data || []).map((golfer) => ({
      member_role: "admin",
      golfers: golfer,
    }));
  }

  const { data, error } = await adminClient()
    .from("golfer_members")
    .select(
      "member_role,golfers(id,slug,display_name,headline,bio,home_state,visibility,passport_mode)",
    )
    .eq("user_id", userId);

  if (error) throw new ApiError(500, error.message);
  return data || [];
}

async function handleDashboardEntries(req: Request, golferId: string) {
  const { user } = await requireReadyUser(req);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const [rounds, memories, achievements, tournaments, photos, goals] = await Promise.all([
    adminClient()
      .from("rounds")
      .select("*,courses(*)")
      .eq("golfer_id", golferId)
      .order("created_at", { ascending: false })
      .limit(30),
    adminClient()
      .from("memories")
      .select("*,courses(*)")
      .eq("golfer_id", golferId)
      .order("created_at", { ascending: false })
      .limit(30),
    adminClient()
      .from("achievements")
      .select("*,courses(*)")
      .eq("golfer_id", golferId)
      .order("created_at", { ascending: false })
      .limit(30),
    adminClient()
      .from("tournaments")
      .select("*,courses(*)")
      .eq("golfer_id", golferId)
      .order("created_at", { ascending: false })
      .limit(30),
    adminClient()
      .from("photos")
      .select("*")
      .eq("golfer_id", golferId)
      .order("created_at", { ascending: false })
      .limit(30),
    adminClient()
      .from("goals")
      .select("*")
      .eq("golfer_id", golferId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  for (const result of [rounds, memories, achievements, tournaments, photos, goals]) {
    if (result.error) throw new ApiError(500, result.error.message);
  }

  return jsonResponse(200, {
    rounds: rounds.data || [],
    memories: memories.data || [],
    achievements: achievements.data || [],
    tournaments: tournaments.data || [],
    photos: await addSignedPhotoUrls(photos.data || [], req),
    goals: goals.data || [],
  });
}

async function handleCreateGolfer(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const displayName = limitedString(body.display_name, 80, "Golfer name");
  const slug = cleanString(body.slug)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!displayName) throw new ApiError(400, "Golfer name is required");
  if (!slug) throw new ApiError(400, "Golfer slug is required");

  const { data: golfer, error } = await adminClient()
    .from("golfers")
    .insert({
      slug,
      display_name: displayName,
      headline: cleanNullableString(body.headline) ||
        "Courses played, memories made, milestones earned.",
      bio: cleanNullableString(body.bio),
      home_state: cleanNullableString(body.home_state),
      visibility: cleanPassportMode(body.passport_mode || body.visibility) === "public"
        ? "public"
        : cleanPassportMode(body.passport_mode || body.visibility) === "link_only"
        ? "unlisted"
        : "private",
      passport_mode: cleanPassportMode(body.passport_mode || body.visibility),
    })
    .select("id,slug,display_name,headline,bio,home_state,visibility,passport_mode")
    .single();

  if (error) {
    if (error.code === "23505") throw new ApiError(409, "That public slug is already taken");
    throw new ApiError(500, error.message);
  }

  const membership = await adminClient()
    .from("golfer_members")
    .insert({
      golfer_id: golfer.id,
      user_id: user.id,
      member_role: "owner",
    });
  if (membership.error) throw new ApiError(500, membership.error.message);

  return jsonResponse(201, { golfer });
}

async function handleUpdateGolfer(req: Request, golferId: string) {
  const { user } = await requireReadyUser(req);
  const id = cleanString(golferId);
  if (!id) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, id);

  const body = await readJson(req);
  const displayName = limitedString(body.display_name, 80, "Golfer name");
  if (!displayName) throw new ApiError(400, "Golfer name is required");

  const passportMode = cleanPassportMode(body.passport_mode || body.visibility);
  const { data, error } = await adminClient()
    .from("golfers")
    .update({
      display_name: displayName,
      headline: limitedNullableString(body.headline, 160, "Headline"),
      bio: limitedNullableString(body.bio, 1200, "Biography"),
      home_state: limitedNullableString(body.home_state, 40, "Home state"),
      visibility: passportMode === "public"
        ? "public"
        : passportMode === "link_only"
        ? "unlisted"
        : "private",
      passport_mode: passportMode,
    })
    .eq("id", id)
    .select("id,slug,display_name,headline,bio,home_state,visibility,passport_mode")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { golfer: data });
}

async function upsertCourse(body: Record<string, unknown>) {
  const name = cleanString(body.name);
  if (!name) throw new ApiError(400, "Course name is required");

  const verificationStatus = cleanCourseVerificationStatus(body.verification_status);
  const verificationSource = cleanCourseVerificationSource(body.verification_source);
  const sourcePlaceId = limitedNullableString(body.source_place_id, 255, "Google place ID");
  const isVerifiedGoogleCourse = verificationStatus === "verified" &&
    verificationSource === "google_places";
  if (isVerifiedGoogleCourse && !sourcePlaceId) {
    throw new ApiError(400, "A verified Google course requires a Google place ID");
  }

  const courseInput = {
    name,
    city: cleanNullableString(body.city),
    state: cleanNullableString(body.state),
    country: cleanString(body.country, "United States"),
    latitude: cleanNumber(body.latitude),
    longitude: cleanNumber(body.longitude),
    verification_status: verificationStatus,
    verification_source: verificationSource,
    source_place_id: sourcePlaceId,
  };

  async function existingGoogleCourse() {
    if (!isVerifiedGoogleCourse || !sourcePlaceId) return null;
    const { data, error } = await adminClient()
      .from("courses")
      .select("*")
      .eq("source_place_id", sourcePlaceId)
      .maybeSingle();
    if (error) throw new ApiError(500, error.message);
    return data;
  }

  // Existing rows are reused without accepting client-supplied changes to a
  // globally shared course. If two requests race after this read, the database
  // unique index chooses one insert and the loser reads that canonical row.
  const existing = await existingGoogleCourse();
  if (existing) return existing;

  const { data, error } = await adminClient()
    .from("courses")
    .insert(courseInput)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505" && isVerifiedGoogleCourse) {
      const racedCourse = await existingGoogleCourse();
      if (racedCourse) return racedCourse;
    }
    throw new ApiError(500, error.message);
  }

  return data;
}

async function handleCreateCourse(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);
  const course = await upsertCourse(body);
  return jsonResponse(201, { course });
}

async function handleLookupCourse(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const query = cleanString(body.query) ||
    [
      cleanString(body.name),
      cleanString(body.city),
      cleanString(body.state),
      cleanString(body.country),
    ].filter(Boolean).join(", ");
  if (!query) throw new ApiError(400, "Course name or search text is required");

  const apiKey = googleKey();
  if (!apiKey) {
    throw new ApiError(503, "Course lookup needs the GOOGLE_PLACES_API_KEY Supabase secret");
  }

  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": apiKey,
      "x-goog-fieldmask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents,places.types",
    },
    body: JSON.stringify({
      textQuery: `${query} golf course`,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof payload?.error?.message === "string"
      ? payload.error.message
      : "Course lookup failed";
    throw new ApiError(502, googlePlacesErrorMessage(message));
  }

  const places: unknown[] = Array.isArray(payload.places) ? payload.places : [];
  const candidates = places
    .map((place: unknown) => normalizePlaceCandidate(place as Record<string, unknown>))
    .filter((candidate: CourseLookupCandidate) =>
      candidate.name && candidate.latitude !== null && candidate.longitude !== null
    )
    .slice(0, 5);

  return jsonResponse(200, { query, candidates });
}

async function handleCreateRound(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const { data, error } = await adminClient()
    .from("rounds")
    .insert({
      golfer_id: golferId,
      course_id: cleanNullableString(body.course_id),
      played_on: cleanDate(body.played_on),
      score: cleanNumber(body.score),
      holes: cleanNumber(body.holes),
      tees: cleanNullableString(body.tees),
      notes: cleanNullableString(body.notes),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
      created_by: user.id,
    })
    .select("*,courses(*)")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, { round: data });
}

async function handleCreateMemory(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const title = limitedString(body.title, 160, "Title");
  if (!title) throw new ApiError(400, "Title is required");
  const { data, error } = await adminClient()
    .from("memories")
    .insert({
      golfer_id: golferId,
      course_id: cleanNullableString(body.course_id),
      round_id: cleanNullableString(body.round_id),
      title,
      entry_type: cleanEntryType(body.entry_type),
      played_on: cleanDate(body.played_on),
      story: cleanNullableString(body.story),
      raw_note: cleanNullableString(body.raw_note),
      tags: stringArray(body.tags),
      publication_status: "draft",
      published_at: null,
      visibility: "private",
      is_approved: false,
      created_by: user.id,
    })
    .select("*,courses(*)")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, { memory: data });
}

async function handleCreateAchievement(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const title = limitedString(body.title, 160, "Title");
  if (!title) throw new ApiError(400, "Title is required");
  const postId = cleanNullableString(body.post_id);
  if (postId) {
    const { data: post, error: postError } = await adminClient().from("memories")
      .select("id").eq("id", postId).eq("golfer_id", golferId).maybeSingle();
    if (postError) throw new ApiError(500, postError.message);
    if (!post) throw new ApiError(400, "Achievement post must belong to the selected golfer");
  }

  const { data, error } = await adminClient()
    .from("achievements")
    .insert({
      golfer_id: golferId,
      title,
      achievement_type: cleanNullableString(body.achievement_type),
      achieved_on: cleanDate(body.achieved_on),
      course_id: cleanNullableString(body.course_id),
      round_id: cleanNullableString(body.round_id),
      post_id: postId,
      value: cleanNullableString(body.value),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
      created_by: user.id,
    })
    .select("*,courses(*)")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, { achievement: data });
}

async function handleCreateTournament(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const eventName = cleanString(body.event_name);
  if (!eventName) throw new ApiError(400, "Event name is required");

  const { data, error } = await adminClient()
    .from("tournaments")
    .insert({
      golfer_id: golferId,
      course_id: cleanNullableString(body.course_id),
      event_name: eventName,
      played_on: cleanDate(body.played_on),
      division: cleanNullableString(body.division),
      score: cleanNullableString(body.score),
      finish: cleanNullableString(body.finish),
      result_url: cleanNullableString(body.result_url),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
      created_by: user.id,
    })
    .select("*,courses(*)")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, { tournament: data });
}

async function handleCreateGoal(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const title = cleanString(body.title);
  if (!title) throw new ApiError(400, "Title is required");

  const { data, error } = await adminClient()
    .from("goals")
    .insert({
      golfer_id: golferId,
      title,
      description: cleanNullableString(body.description),
      progress_label: cleanNullableString(body.progress_label),
      status: cleanGoalStatus(body.status),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
      sort_order: cleanNumber(body.sort_order) || 0,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, { goal: data });
}

async function handleCreatePhoto(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  if (!golferId) throw new ApiError(400, "golfer_id is required");
  await requireEditableGolfer(user.id, golferId);

  const storagePath = cleanString(body.storage_path);
  if (!storagePath) throw new ApiError(400, "storage_path is required");
  if (!storagePath.startsWith(`${golferId}/`)) {
    throw new ApiError(400, "Photo storage path must belong to the selected golfer");
  }

  const linkedType = cleanLinkedType(body.linked_type);
  const postId = cleanNullableString(body.post_id) ||
    (linkedType === "memory" ? cleanNullableString(body.linked_id) : null);
  if (postId) {
    const { data: post, error: postError } = await adminClient()
      .from("memories")
      .select("id,golfer_id")
      .eq("id", postId)
      .maybeSingle();
    if (postError) throw new ApiError(500, postError.message);
    if (!post || post.golfer_id !== golferId) {
      throw new ApiError(400, "Photo post must belong to the selected golfer");
    }
  }
  const { data, error } = await adminClient()
    .from("photos")
    .insert({
      golfer_id: golferId,
      storage_path: storagePath,
      caption: cleanNullableString(body.caption),
      linked_type: linkedType,
      linked_id: cleanNullableString(body.linked_id),
      post_id: postId,
      is_cover: cleanBoolean(body.is_cover),
      display_order: Math.max(0, Math.trunc(cleanNumber(body.display_order) || 0)),
      width: cleanNumber(body.width),
      height: cleanNumber(body.height),
      visibility: linkedType === "golfer" ? "public" : "private",
      is_approved: linkedType === "golfer",
      uploaded_by: user.id,
    })
    .select(
      "id,golfer_id,storage_path,caption,linked_type,linked_id,post_id,is_cover,display_order,width,height",
    )
    .single();

  if (error) throw new ApiError(500, error.message);
  const [signedPhoto] = await addSignedPhotoUrls([data as Record<string, unknown>], req);
  return jsonResponse(201, {
    photo: safePhoto(signedPhoto || data as Record<string, unknown>, requestApiBase(req)),
  });
}

async function handleReplaceProfilePhoto(req: Request, golferIdValue: string) {
  const { user } = await requireReadyUser(req);
  const golferId = cleanString(golferIdValue);
  if (!golferId) throw new ApiError(400, "golfer id is required");
  await requireEditableGolfer(user.id, golferId);

  const body = await readJson(req);
  const storagePath = cleanString(body.storage_path);
  if (!storagePath) throw new ApiError(400, "storage_path is required");
  if (!storagePath.startsWith(`${golferId}/`)) {
    throw new ApiError(400, "Photo storage path must belong to the selected golfer");
  }

  const client = adminClient();
  const { data: existingRows, error: existingError } = await client
    .from("photos")
    .select("id,storage_path")
    .eq("golfer_id", golferId)
    .eq("linked_type", "golfer")
    .order("created_at", { ascending: false })
    .limit(1);
  if (existingError) throw new ApiError(500, existingError.message);

  const existing = existingRows?.[0] as Record<string, unknown> | undefined;
  const previousPath = cleanString(existing?.storage_path);
  const payload = {
    golfer_id: golferId,
    storage_path: storagePath,
    caption: limitedNullableString(body.caption, 240, "Caption") || "Profile photo",
    linked_type: "golfer",
    linked_id: null,
    post_id: null,
    is_cover: false,
    display_order: 0,
    width: cleanNumber(body.width),
    height: cleanNumber(body.height),
    visibility: "public",
    is_approved: true,
    uploaded_by: user.id,
  };

  let saved: Record<string, unknown> | null = null;
  if (existing?.id) {
    const update = await client
      .from("photos")
      .update(payload)
      .eq("id", existing.id)
      .select(
        "id,golfer_id,storage_path,caption,linked_type,linked_id,post_id,is_cover,display_order,width,height",
      )
      .single();
    if (update.error) throw new ApiError(500, update.error.message);
    saved = update.data as Record<string, unknown>;
  } else {
    const insert = await client
      .from("photos")
      .insert(payload)
      .select(
        "id,golfer_id,storage_path,caption,linked_type,linked_id,post_id,is_cover,display_order,width,height",
      )
      .single();

    if (insert.error?.code === "23505") {
      // A second browser may have created the row after our initial lookup.
      const retry = await client
        .from("photos")
        .update(payload)
        .eq("golfer_id", golferId)
        .eq("linked_type", "golfer")
        .select(
          "id,golfer_id,storage_path,caption,linked_type,linked_id,post_id,is_cover,display_order,width,height",
        )
        .single();
      if (retry.error) throw new ApiError(500, retry.error.message);
      saved = retry.data as Record<string, unknown>;
    } else if (insert.error) {
      throw new ApiError(500, insert.error.message);
    } else {
      saved = insert.data as Record<string, unknown>;
    }
  }

  if (previousPath && previousPath !== storagePath) {
    // The database already points at the new object, so a storage cleanup
    // failure must not turn a successful replacement into a false UI error.
    await client.storage.from(photoBucket).remove([previousPath]);
  }

  const [signedPhoto] = await addSignedPhotoUrls(saved ? [saved] : [], req);
  return jsonResponse(200, {
    photo: safePhoto(signedPhoto || saved || {}, requestApiBase(req)),
  });
}

async function loadEditableEntry(req: Request, kind: string, id: string) {
  const { user } = await requireReadyUser(req);
  const entryKind = cleanEntryKind(kind);
  if (!entryKind) throw new ApiError(404, "Entry type not found");
  const entryId = cleanString(id);
  if (!entryId) throw new ApiError(400, "Entry id is required");

  const { data, error } = await adminClient()
    .from(entryKind)
    .select("*")
    .eq("id", entryId)
    .maybeSingle();

  if (error) throw new ApiError(500, error.message);
  if (!data) throw new ApiError(404, "Entry not found");

  const golferId = cleanString((data as Record<string, unknown>).golfer_id);
  if (!golferId) throw new ApiError(500, "Entry is missing golfer_id");
  await requireEditableGolfer(user.id, golferId);

  return { user, entryKind, entry: data as Record<string, unknown>, golferId };
}

function updatePayload(kind: string, body: Record<string, unknown>) {
  if (kind === "rounds") {
    return {
      course_id: cleanNullableString(body.course_id),
      played_on: cleanDate(body.played_on),
      score: cleanNumber(body.score),
      holes: cleanNumber(body.holes),
      tees: cleanNullableString(body.tees),
      notes: cleanNullableString(body.notes),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
    };
  }
  if (kind === "memories") {
    const title = cleanString(body.title);
    if (!title) throw new ApiError(400, "Title is required");
    return {
      course_id: cleanNullableString(body.course_id),
      round_id: cleanNullableString(body.round_id),
      title,
      entry_type: cleanEntryType(body.entry_type),
      played_on: cleanDate(body.played_on),
      story: cleanNullableString(body.story),
      raw_note: cleanNullableString(body.raw_note),
      tags: stringArray(body.tags),
      publication_status: "draft",
      published_at: null,
      visibility: "private",
      is_approved: false,
    };
  }
  if (kind === "achievements") {
    const title = cleanString(body.title);
    if (!title) throw new ApiError(400, "Title is required");
    return {
      title,
      achievement_type: cleanNullableString(body.achievement_type),
      achieved_on: cleanDate(body.achieved_on),
      course_id: cleanNullableString(body.course_id),
      round_id: cleanNullableString(body.round_id),
      value: cleanNullableString(body.value),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
    };
  }
  if (kind === "tournaments") {
    const eventName = cleanString(body.event_name);
    if (!eventName) throw new ApiError(400, "Event name is required");
    return {
      course_id: cleanNullableString(body.course_id),
      event_name: eventName,
      played_on: cleanDate(body.played_on),
      division: cleanNullableString(body.division),
      score: cleanNullableString(body.score),
      finish: cleanNullableString(body.finish),
      result_url: cleanNullableString(body.result_url),
      story: cleanNullableString(body.story),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
    };
  }
  if (kind === "photos") {
    const payload: Record<string, unknown> = {};
    if (Object.hasOwn(body, "caption")) {
      payload.caption = cleanNullableString(body.caption);
    }
    if (Object.hasOwn(body, "linked_type")) {
      payload.linked_type = cleanLinkedType(body.linked_type);
    }
    if (Object.hasOwn(body, "linked_id")) {
      payload.linked_id = cleanNullableString(body.linked_id);
    }
    if (Object.hasOwn(body, "post_id")) {
      payload.post_id = cleanNullableString(body.post_id);
    }
    if (Object.hasOwn(body, "is_cover")) {
      payload.is_cover = cleanBoolean(body.is_cover);
    }
    if (Object.hasOwn(body, "display_order")) {
      payload.display_order = Math.max(0, Math.trunc(cleanNumber(body.display_order) || 0));
    }
    if (Object.hasOwn(body, "visibility")) {
      payload.visibility = cleanVisibility(body.visibility);
    }
    if (Object.hasOwn(body, "is_approved")) {
      payload.is_approved = cleanBoolean(body.is_approved);
    }
    if (!Object.keys(payload).length) {
      throw new ApiError(400, "At least one photo field is required");
    }
    return payload;
  }
  if (kind === "goals") {
    const title = cleanString(body.title);
    if (!title) throw new ApiError(400, "Title is required");
    return {
      title,
      description: cleanNullableString(body.description),
      progress_label: cleanNullableString(body.progress_label),
      status: cleanGoalStatus(body.status),
      visibility: cleanVisibility(body.visibility),
      is_approved: cleanBoolean(body.is_approved),
      sort_order: cleanNumber(body.sort_order) || 0,
    };
  }
  throw new ApiError(404, "Entry type not found");
}

async function handleUpdateEntry(req: Request, kind: string, id: string) {
  const current = await loadEditableEntry(req, kind, id);
  const body = await readJson(req);
  const payload = updatePayload(current.entryKind, body);

  if (current.entryKind === "photos" || current.entryKind === "goals") {
    const { data, error } = await adminClient()
      .from(current.entryKind)
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw new ApiError(500, error.message);
    if (current.entryKind === "photos") {
      const signed = await addSignedPhotoUrls([data as Record<string, unknown>], req);
      return jsonResponse(200, { entry: signed[0] });
    }
    return jsonResponse(200, { entry: data });
  }

  const { data, error } = await adminClient()
    .from(current.entryKind)
    .update(payload)
    .eq("id", id)
    .select("*,courses(*)")
    .single();

  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { entry: data });
}

async function handleDeleteEntry(req: Request, kind: string, id: string) {
  const current = await loadEditableEntry(req, kind, id);
  const storagePath = current.entryKind === "photos" ? cleanString(current.entry.storage_path) : "";

  const { error } = await adminClient()
    .from(current.entryKind)
    .delete()
    .eq("id", id);

  if (error) throw new ApiError(500, error.message);

  if (storagePath) {
    await adminClient().storage.from(photoBucket).remove([storagePath]);
  }

  return jsonResponse(200, { deleted: true });
}

function parsePastedEntry(value: unknown) {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "AI result must be a JSON object");
  }
  const body = parsed as Record<string, unknown>;
  return {
    entry_type: cleanEntryType(body.entry_type),
    title: cleanString(body.title, "Untitled golf memory"),
    course: body.course && typeof body.course === "object" ? body.course : {},
    round: body.round && typeof body.round === "object" ? body.round : {},
    achievement: body.achievement && typeof body.achievement === "object" ? body.achievement : {},
    tournament: body.tournament && typeof body.tournament === "object" ? body.tournament : {},
    story: cleanString(body.story),
    tags: normalizeAiTags(body.tags),
    visibility: cleanVisibility(body.visibility),
    course_lookup_query: cleanNullableString(body.course_lookup_query),
    confidence: ["high", "medium", "low"].includes(cleanString(body.confidence).toLowerCase())
      ? cleanString(body.confidence).toLowerCase()
      : "low",
    questions: normalizeAiQuestions(body.questions),
  };
}

async function handleParsePastedResult(req: Request) {
  await requireReadyUser(req);
  const body = await readJson(req);
  try {
    return jsonResponse(200, { draft: parsePastedEntry(body.result ?? body) });
  } catch (error) {
    if (error instanceof SyntaxError) throw new ApiError(400, "Pasted AI result is not valid JSON");
    throw error;
  }
}

function aiPrompt(note: string) {
  return `You are helping turn a junior golfer's rough golf note into a structured Junior Golf Passport entry.

Return only valid JSON. Do not include markdown. Do not include comments. If you are unsure about a value, use null and add a question in the questions array. Do not invent scores, dates, exact course identities, or locations. You may infer a likely course city/state from a distinctive course name only when the note gives enough context.

Rough note:
"""
${note}
"""

Return JSON with this shape:
{
  "entry_type": "course_played | round | achievement | tournament | memory",
  "title": "short title",
  "course": {
    "name": "course name or null",
    "city": "city or null",
    "state": "state or null",
    "country": "country or null"
  },
  "round": {
    "played_on": "YYYY-MM-DD or null",
    "score": null,
    "holes": null,
    "highlight": "short highlight or null"
  },
  "achievement": {
    "type": "achievement type or null",
    "value": "achievement value or null"
  },
  "tournament": {
    "name": "event name or null",
    "division": "division or null",
    "finish": "finish or null"
  },
  "story": "polished public-friendly story draft",
  "tags": ["short tag", "another short tag"],
  "visibility": "private",
  "course_lookup_query": "course name city state country for later map verification, or null",
  "confidence": "high | medium | low",
  "questions": ["question one if needed"]
}

Tags must be short labels of no more than 64 characters each. Prefer 2-4 words per tag.
Questions may be complete sentences.`;
}

async function handleDraftEntry(req: Request) {
  const { user, profile } = await requireReadyUser(req);
  if (!profile.has_ai_access) {
    throw new ApiError(402, "Built-in AI requires AI access. Use Your Own AI is free.");
  }

  const body = await readJson(req);
  const note = cleanString(body.note);
  if (!note) throw new ApiError(400, "A rough note is required");

  const startedAt = new Date().toISOString();
  const model = optionalEnv("OPENAI_MODEL") || "gpt-5.4-mini";
  const dailyLimit = aiDailyLimit();
  const { count: usedToday, error: limitError } = await adminClient()
    .from("ai_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("request_type", "draft_entry")
    .neq("status", "failed")
    .gte("created_at", utcDayStartIso());

  if (limitError) throw new ApiError(500, limitError.message);
  if ((usedToday || 0) >= dailyLimit) {
    throw new ApiError(
      429,
      `Built-in AI daily limit reached (${dailyLimit}/day). Use Your Own AI is still free.`,
    );
  }

  let aiRequestId: string | null = null;

  const insert = await adminClient()
    .from("ai_requests")
    .insert({
      user_id: user.id,
      golfer_id: cleanNullableString(body.golfer_id),
      request_type: "draft_entry",
      model,
      status: "pending",
    })
    .select("id")
    .single();
  if (insert.error) throw new ApiError(500, insert.error.message);
  aiRequestId = insert.data.id;

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "authorization": `Bearer ${env("OPENAI_API_KEY")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: aiPrompt(note),
        text: {
          format: {
            type: "json_schema",
            name: "passport_entry",
            strict: true,
            schema: passportEntrySchema,
          },
        },
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      throw new ApiError(502, result?.error?.message || "OpenAI request failed");
    }

    const outputText = result.output_text ||
      result.output?.flatMap((item: Record<string, unknown>) =>
        Array.isArray(item.content) ? item.content : []
      )
        ?.map((content: Record<string, unknown>) => content.text)
        ?.filter(Boolean)
        ?.join("\n");

    const draft = parsePastedEntry(String(outputText || ""));
    await adminClient()
      .from("ai_requests")
      .update({
        status: "succeeded",
        provider_request_id: result.id || null,
        token_usage_json: result.usage || {},
        completed_at: new Date().toISOString(),
      })
      .eq("id", aiRequestId);

    return jsonResponse(200, { draft, ai_request_id: aiRequestId, started_at: startedAt });
  } catch (error) {
    await adminClient()
      .from("ai_requests")
      .update({
        status: "failed",
        error_message: error instanceof Error ? error.message : "AI request failed",
        completed_at: new Date().toISOString(),
      })
      .eq("id", aiRequestId);
    throw error;
  }
}

async function optionalUser(req: Request): Promise<ApiUser | null> {
  const match = (req.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const { data, error } = await adminClient().auth.getUser(match[1]);
  return error || !data.user ? null : { id: data.user.id, email: data.user.email };
}

async function canEditGolfer(userId: string | null, golferId: string) {
  if (!userId) return false;
  const [{ data: profile }, { data }] = await Promise.all([
    adminClient().from("profiles").select("role,must_change_password").eq("id", userId)
      .maybeSingle(),
    adminClient().from("golfer_members").select("member_role")
      .eq("golfer_id", golferId).eq("user_id", userId).maybeSingle(),
  ]);
  if (!profile || profile.must_change_password) return false;
  if (profile.role === "admin") return true;
  return Boolean(data && ["owner", "editor"].includes(String(data.member_role)));
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function activeShareToken(token: string) {
  if (token.length < 32 || token.length > 256) return null;
  const { data } = await adminClient().from("passport_share_tokens")
    .select("id,golfer_id,expires_at,revoked_at").eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (!data || data.revoked_at || (data.expires_at && Date.parse(data.expires_at) <= Date.now())) {
    return null;
  }
  return data;
}

async function signCourseCovers(rows: Record<string, unknown>[], req: Request) {
  const paths = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const course = row.courses as Record<string, unknown> | null;
    if (!course) continue;
    const linked = course.course_covers;
    const cover = (Array.isArray(linked) ? linked[0] : linked) as Record<string, unknown> | null;
    if (!cover?.storage_path) continue;
    paths.set(cleanString(cover.storage_path), {
      id: course.id,
      credit: cover.credit,
      source: cover.source_url,
      license: cover.license_url,
    });
  }
  if (!paths.size) return [];
  const { data } = await adminClient().storage.from("course-photos").createSignedUrls([
    ...paths.keys(),
  ], 3600);
  return (data || []).flatMap((item) => {
    if (!item.path || !item.signedUrl || !paths.has(item.path)) return [];
    return [{ ...paths.get(item.path), url: clientFacingSignedUrl(item.signedUrl, req) }];
  });
}

async function passportBundle(
  req: Request,
  golfer: Record<string, unknown>,
  owner: boolean,
  shareToken = "",
) {
  const golferId = cleanString(golfer.id);
  let postQuery = adminClient().from("memories").select(
    "id,title,story,raw_note,played_on,entry_type,tags,publication_status,published_at,courses(id,name,city,state,country,latitude,longitude,photo_url,verification_status,course_covers(storage_path,credit,source_url,license_url))",
  ).eq("golfer_id", golferId).order("played_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!owner) postQuery = postQuery.eq("publication_status", "shared");
  const postsPromise = Promise.resolve(postQuery.limit(owner ? 100 : 60));
  let photoQuery = adminClient().from("photos")
    .select(
      "id,storage_path,caption,linked_type,linked_id,post_id,is_cover,display_order,width,height",
    )
    .eq("golfer_id", golferId).order("display_order", { ascending: true });
  if (!owner) {
    photoQuery = photoQuery.eq("is_approved", true).in("visibility", ["public", "unlisted"]);
  }
  let courseHistoryQuery = adminClient().from("rounds").select(
    "post_id,memories!rounds_post_id_fkey(golfer_id,publication_status),courses(id,name,city,state,country,latitude,longitude,photo_url,verification_status,course_covers(storage_path,credit,source_url,license_url))",
  ).eq("golfer_id", golferId);
  if (!owner) {
    courseHistoryQuery = courseHistoryQuery.eq("is_approved", true).in("visibility", [
      "public",
      "unlisted",
    ]);
  }
  const [postsResult, photosResult, courseHistoryResult] = await Promise.all([
    postsPromise,
    photoQuery.limit(200),
    courseHistoryQuery,
  ]);
  if (postsResult.error) throw new ApiError(500, postsResult.error.message);
  const courseHistory = ((courseHistoryResult.data || []) as Record<string, unknown>[]).filter(
    (row) => {
      if (!row.post_id) return true;
      const memory = row.memories as Record<string, unknown> | null;
      return memory?.golfer_id === golferId && (owner || memory.publication_status === "shared");
    },
  );
  const postRows = (postsResult.data || []) as Record<string, unknown>[];
  const postIds = postRows.map((post) => cleanString(post.id)).filter(Boolean);

  const photoRows = ((photosResult.data || []) as Record<string, unknown>[]).filter((photo) =>
    cleanString(photo.linked_type) === "golfer" || postIds.includes(cleanString(photo.post_id))
  );
  const empty = Promise.resolve({ data: [], error: null });
  let achievementsQuery = adminClient().from("achievements")
    .select("id,post_id,title,achievement_type,achieved_on,value,story")
    .in("post_id", postIds);
  let stampsQuery = adminClient().from("memory_stamps").select(
    "id,post_id,stamp_type,label,achievement_id,x_percent,y_percent,scale,rotation,layer_order,is_visible",
  ).in("post_id", postIds).order("layer_order", { ascending: true });
  let roundsQuery = adminClient().from("rounds")
    .select("id,post_id,played_on,score,holes,tees,story")
    .in("post_id", postIds);
  let tournamentsQuery = adminClient().from("tournaments")
    .select("id,post_id,event_name,played_on,division,score,finish,result_url,story")
    .in("post_id", postIds);
  let goalsQuery = adminClient().from("goals")
    .select("id,title,description,progress_label,status,sort_order")
    .eq("golfer_id", golferId)
    .order("sort_order", { ascending: true });
  if (!owner) {
    achievementsQuery = achievementsQuery.eq("is_approved", true).in("visibility", [
      "public",
      "unlisted",
    ]);
    stampsQuery = stampsQuery.eq("is_visible", true);
    roundsQuery = roundsQuery.eq("is_approved", true).in("visibility", ["public", "unlisted"]);
    tournamentsQuery = tournamentsQuery.eq("is_approved", true).in("visibility", [
      "public",
      "unlisted",
    ]);
    goalsQuery = goalsQuery.eq("is_approved", true).in("visibility", ["public", "unlisted"]);
  }
  const [
    achievementsResult,
    goalsResult,
    stampsResult,
    roundsResult,
    tournamentsResult,
    signedCovers,
    rangeDays,
    stateStamps,
    signedPhotoRows,
  ] = await Promise.all([
    postIds.length ? achievementsQuery : empty,
    goalsQuery,
    postIds.length ? stampsQuery : empty,
    postIds.length ? roundsQuery : empty,
    postIds.length ? tournamentsQuery : empty,
    signCourseCovers([...postRows, ...courseHistory], req),
    owner
      ? adminClient().from("range_days").select("id,played_on,headline")
        .eq("golfer_id", golferId).order("played_on", { ascending: false })
      : empty,
    adminClient().rpc("passport_state_stamps", { target_golfer: golferId, include_private: owner }),
    addSignedPhotoUrls(photoRows, req),
  ]);
  for (
    const result of [
      photosResult,
      achievementsResult,
      goalsResult,
      stampsResult,
      roundsResult,
      tournamentsResult,
      courseHistoryResult,
      stateStamps,
    ]
  ) {
    if (result.error) throw new ApiError(500, result.error.message);
  }
  const achievements = (achievementsResult.data || []) as Record<string, unknown>[];
  const rounds = (roundsResult.data || []) as Record<string, unknown>[];
  const tournaments = (tournamentsResult.data || []) as Record<string, unknown>[];
  const courseMap = new Map<string, ReturnType<typeof safeCourse>>();
  for (const post of postRows) {
    const safe = post.courses && typeof post.courses === "object"
      ? safeCourse(post.courses as Record<string, unknown>)
      : null;
    if (safe?.id) courseMap.set(safe.id, safe);
  }
  for (const row of courseHistory) {
    const safe = row.courses && typeof row.courses === "object"
      ? safeCourse(row.courses as Record<string, unknown>)
      : null;
    if (safe?.id) courseMap.set(safe.id, safe);
  }
  const posts = postRows.map((row) => {
    const id = cleanString(row.id);
    return {
      ...safePost(row),
      ...(owner ? { private_note: cleanNullableString(row.raw_note) } : {}),
      round: safeRound(rounds.find((item) => cleanString(item.post_id) === id)),
      tournament: safeTournament(tournaments.find((item) => cleanString(item.post_id) === id)),
      achievements: achievements.filter((item) => cleanString(item.post_id) === id)
        .map(safeAchievement),
    };
  });
  return {
    golfer: safeGolfer(golfer),
    owner,
    ...(owner ? { range_days: rangeDays.data || [] } : {}),
    state_stamps: stateStamps.data || [],
    course_covers: signedCovers,
    posts,
    photos: signedPhotoRows.map((photo) =>
      safePhoto(
        photo as Record<string, unknown>,
        requestApiBase(req),
        shareToken || null,
      )
    ),
    achievements: achievements.map(safeAchievement),
    goals: (goalsResult.data || []).map((goal) => safeGoal(goal as Record<string, unknown>)),
    stamps: (stampsResult.data || []).map((stamp) => safeStamp(stamp as Record<string, unknown>)),
    courses: Array.from(courseMap.values()),
  };
}

async function handlePassportBySlug(req: Request, slug: string) {
  const [user, { data: golfer, error }] = await Promise.all([
    optionalUser(req),
    adminClient().from("golfers")
      .select("id,slug,display_name,headline,bio,home_state,passport_mode")
      .eq("slug", slug.toLowerCase()).maybeSingle(),
  ]);
  if (error) throw new ApiError(500, error.message);
  if (!golfer) throw new ApiError(404, "Passport not found");
  const owner = await canEditGolfer(user?.id || null, golfer.id);
  const rawShare = cleanString(new URL(req.url).searchParams.get("share"));
  const share = rawShare ? await activeShareToken(rawShare) : null;
  const shared = Boolean(share && share.golfer_id === golfer.id);
  if (golfer.passport_mode !== "public" && !owner && !shared) {
    throw new ApiError(404, "Passport not found");
  }
  const preview = new URL(req.url).searchParams.get("preview") === "1";
  return jsonResponse(
    200,
    await passportBundle(req, golfer, owner && !preview, shared ? rawShare : ""),
  );
}

async function handlePassportByShare(req: Request, token: string) {
  const share = await activeShareToken(token);
  if (!share) throw new ApiError(404, "Share link is invalid or revoked");
  const { data: golfer, error } = await adminClient().from("golfers")
    .select("id,slug,display_name,headline,bio,home_state,passport_mode")
    .eq("id", share.golfer_id).maybeSingle();
  if (error) throw new ApiError(500, error.message);
  if (!golfer) throw new ApiError(404, "Passport not found");
  return jsonResponse(200, await passportBundle(req, golfer, false, token));
}

async function handlePassportDirectory() {
  const { data, error } = await adminClient().from("golfers")
    .select("id,slug,display_name,headline,bio,home_state,passport_mode")
    .eq("passport_mode", "public").order("display_name");
  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { golfers: (data || []).map(safeGolfer) });
}

async function editablePost(req: Request, postId: string) {
  const { user } = await requireReadyUser(req);
  const { data, error } = await adminClient().from("memories")
    .select("id,golfer_id,title").eq("id", postId).maybeSingle();
  if (error) throw new ApiError(500, error.message);
  if (!data) throw new ApiError(404, "Post not found");
  await requireEditableGolfer(user.id, data.golfer_id);
  return { user, post: data };
}

async function syncPostDetails(
  postId: string,
  golferId: string,
  courseId: string | null,
  playedOn: string | null,
  userId: string,
  body: Record<string, unknown>,
) {
  if (Object.prototype.hasOwnProperty.call(body, "round")) {
    const input = body.round && typeof body.round === "object"
      ? body.round as Record<string, unknown>
      : null;
    const score = input ? cleanNumber(input.score) : null;
    const holes = input ? cleanNumber(input.holes) : null;
    const tees = input ? limitedNullableString(input.tees, 80, "Tees") : null;
    if (score !== null && (score < 1 || score > 300)) {
      throw new ApiError(400, "Round score must be between 1 and 300");
    }
    if (holes !== null && ![9, 18].includes(holes)) {
      throw new ApiError(400, "Round holes must be 9 or 18");
    }
    if (score === null && holes === null && !tees) {
      const deletion = await adminClient().from("rounds").delete().eq("post_id", postId);
      if (deletion.error) throw new ApiError(500, deletion.error.message);
    } else {
      const payload = {
        golfer_id: golferId,
        post_id: postId,
        course_id: courseId,
        played_on: playedOn,
        score,
        holes,
        tees,
        story: null,
        visibility: "private",
        is_approved: false,
      };
      const existing = await adminClient().from("rounds").select("id").eq("post_id", postId)
        .maybeSingle();
      if (existing.error) throw new ApiError(500, existing.error.message);
      const write = existing.data
        ? await adminClient().from("rounds").update(payload).eq("id", existing.data.id)
        : await adminClient().from("rounds").insert({ ...payload, created_by: userId });
      if (write.error) throw new ApiError(500, write.error.message);
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "tournament")) {
    const input = body.tournament && typeof body.tournament === "object"
      ? body.tournament as Record<string, unknown>
      : null;
    const eventName = input ? limitedString(input.event_name, 160, "Tournament event") : "";
    if (!eventName) {
      const deletion = await adminClient().from("tournaments").delete().eq("post_id", postId);
      if (deletion.error) throw new ApiError(500, deletion.error.message);
    } else {
      const payload = {
        golfer_id: golferId,
        post_id: postId,
        course_id: courseId,
        event_name: eventName,
        played_on: playedOn,
        division: limitedNullableString(input?.division, 100, "Tournament division"),
        score: limitedNullableString(input?.score, 40, "Tournament score"),
        finish: limitedNullableString(input?.finish, 80, "Tournament finish"),
        story: null,
        visibility: "private",
        is_approved: false,
      };
      const existing = await adminClient().from("tournaments").select("id").eq("post_id", postId)
        .maybeSingle();
      if (existing.error) throw new ApiError(500, existing.error.message);
      const write = existing.data
        ? await adminClient().from("tournaments").update(payload).eq("id", existing.data.id)
        : await adminClient().from("tournaments").insert({ ...payload, created_by: userId });
      if (write.error) throw new ApiError(500, write.error.message);
    }
  }
}

async function handleCreatePost(req: Request) {
  const { user } = await requireReadyUser(req);
  const body = await readJson(req);
  const golferId = cleanString(body.golfer_id);
  const title = limitedString(body.title, 160, "Title");
  if (!golferId || !title) throw new ApiError(400, "golfer_id and title are required");
  await requireEditableGolfer(user.id, golferId);
  const { data, error } = await adminClient().from("memories").insert({
    golfer_id: golferId,
    course_id: cleanNullableString(body.course_id),
    title,
    entry_type: cleanEntryType(body.entry_type),
    played_on: cleanDate(body.played_on),
    story: limitedNullableString(body.story, 8_000, "Story"),
    raw_note: limitedNullableString(body.private_note || body.raw_note, 8_000, "Private note"),
    tags: stringArray(body.tags),
    publication_status: "draft",
    visibility: "private",
    is_approved: false,
    created_by: user.id,
  }).select(
    "id,title,story,raw_note,played_on,entry_type,tags,publication_status,published_at,courses(id,name,city,state,country,latitude,longitude,photo_url,verification_status)",
  ).single();
  if (error) throw new ApiError(500, error.message);
  await syncPostDetails(
    data.id,
    golferId,
    cleanNullableString(body.course_id),
    cleanDate(body.played_on),
    user.id,
    body,
  );
  return jsonResponse(201, {
    post: { ...safePost(data), private_note: cleanNullableString(data.raw_note) },
  });
}

async function handleUpdatePost(req: Request, postId: string) {
  const editable = await editablePost(req, postId);
  const body = await readJson(req);
  const title = limitedString(body.title, 160, "Title");
  if (!title) throw new ApiError(400, "Title is required");
  const { data, error } = await adminClient().from("memories").update({
    course_id: cleanNullableString(body.course_id),
    title,
    entry_type: cleanEntryType(body.entry_type),
    played_on: cleanDate(body.played_on),
    story: limitedNullableString(body.story, 8_000, "Story"),
    raw_note: limitedNullableString(body.private_note || body.raw_note, 8_000, "Private note"),
    tags: stringArray(body.tags),
    publication_status: "draft",
    published_at: null,
    visibility: "private",
    is_approved: false,
  }).eq("id", postId).select(
    "id,title,story,raw_note,played_on,entry_type,tags,publication_status,published_at,courses(id,name,city,state,country,latitude,longitude,photo_url,verification_status)",
  ).single();
  if (error) throw new ApiError(500, error.message);
  await syncPostDetails(
    postId,
    editable.post.golfer_id,
    cleanNullableString(body.course_id),
    cleanDate(body.played_on),
    editable.user.id,
    body,
  );
  await adminClient().from("photos").update({ visibility: "private", is_approved: false })
    .eq("post_id", postId);
  return jsonResponse(200, {
    post: { ...safePost(data), private_note: cleanNullableString(data.raw_note) },
  });
}

async function handlePublishPost(req: Request, postId: string, publish: boolean) {
  await editablePost(req, postId);
  const { data, error } = await adminClient().from("memories").update({
    publication_status: publish ? "shared" : "draft",
    published_at: publish ? new Date().toISOString() : null,
    visibility: publish ? "public" : "private",
    is_approved: publish,
  }).eq("id", postId).select(
    "id,title,story,played_on,entry_type,tags,publication_status,published_at,courses(id,name,city,state,country,latitude,longitude,photo_url,verification_status)",
  ).single();
  if (error) throw new ApiError(500, error.message);
  await Promise.all([
    adminClient().from("photos").update({
      visibility: publish ? "public" : "private",
      is_approved: publish,
    }).eq("post_id", postId),
    adminClient().from("achievements").update({
      visibility: publish ? "public" : "private",
      is_approved: publish,
    }).eq("post_id", postId),
    adminClient().from("rounds").update({
      visibility: publish ? "public" : "private",
      is_approved: publish,
    }).eq("post_id", postId),
    adminClient().from("tournaments").update({
      visibility: publish ? "public" : "private",
      is_approved: publish,
    }).eq("post_id", postId),
  ]);
  return jsonResponse(200, { post: safePost(data) });
}

async function handleDeletePost(req: Request, postId: string) {
  const { post } = await editablePost(req, postId);
  const body = await readJson(req);
  if (body.confirm !== true && cleanString(body.confirm) !== cleanString(post.title)) {
    throw new ApiError(400, "Deletion must be confirmed");
  }
  const { data: photos } = await adminClient().from("photos").select("storage_path")
    .eq("post_id", postId);
  const { error } = await adminClient().from("memories").delete().eq("id", postId);
  if (error) throw new ApiError(500, error.message);
  const paths = (photos || []).map((photo) => photo.storage_path).filter(Boolean);
  if (paths.length) await adminClient().storage.from(photoBucket).remove(paths);
  return jsonResponse(200, { deleted: true });
}

async function handleReplaceStamps(req: Request, postId: string) {
  await editablePost(req, postId);
  const body = await readJson(req);
  const input = Array.isArray(body.stamps) ? body.stamps : [];
  if (input.length > 12) throw new ApiError(400, "A post can have at most 12 stamps");
  const stamps = input.map((value, index) => {
    const row = value as Record<string, unknown>;
    const x = cleanNumber(row.x_percent);
    const y = cleanNumber(row.y_percent);
    const scale = cleanNumber(row.scale);
    const rotation = cleanNumber(row.rotation);
    if (
      !row || x === null || x < 0 || x > 100 || y === null || y < 0 || y > 100 ||
      scale === null || scale < 0.5 || scale > 2 ||
      rotation === null || rotation < -180 || rotation > 180
    ) throw new ApiError(400, "Invalid stamp layout");
    const label = cleanString(row.label);
    if (!label || label.length > 80) throw new ApiError(400, "Stamp label is required");
    return {
      post_id: postId,
      stamp_type: ["passport", "achievement", "custom"].includes(cleanString(row.stamp_type))
        ? cleanString(row.stamp_type)
        : "custom",
      label,
      achievement_id: cleanNullableString(row.achievement_id),
      x_percent: x,
      y_percent: y,
      scale,
      rotation,
      layer_order: Math.max(0, Math.min(100, Math.trunc(cleanNumber(row.layer_order) ?? index))),
      is_visible: row.is_visible !== false,
    };
  });
  const achievementIds = Array.from(
    new Set(
      stamps.map((stamp) => stamp.achievement_id).filter(
        (id): id is string => Boolean(id),
      ),
    ),
  );
  if (achievementIds.length) {
    const { data: ownedAchievements, error: achievementError } = await adminClient()
      .from("achievements").select("id").eq("post_id", postId).in("id", achievementIds);
    if (achievementError) throw new ApiError(500, achievementError.message);
    if ((ownedAchievements || []).length !== achievementIds.length) {
      throw new ApiError(400, "Every linked achievement must belong to this post");
    }
  }
  const deletion = await adminClient().from("memory_stamps").delete().eq("post_id", postId);
  if (deletion.error) throw new ApiError(500, deletion.error.message);
  if (!stamps.length) return jsonResponse(200, { stamps: [] });
  const { data, error } = await adminClient().from("memory_stamps").insert(stamps).select(
    "id,post_id,stamp_type,label,achievement_id,x_percent,y_percent,scale,rotation,layer_order,is_visible",
  );
  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, {
    stamps: (data || []).map((stamp) => safeStamp(stamp as Record<string, unknown>)),
  });
}

function randomShareToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function handleShareTokens(req: Request, golferId: string) {
  const { user } = await requireReadyUser(req);
  await requireEditableGolfer(user.id, golferId);
  if (req.method === "GET") {
    const { data, error } = await adminClient().from("passport_share_tokens")
      .select("id,label,expires_at,revoked_at,created_at,last_used_at").eq("golfer_id", golferId)
      .order("created_at", { ascending: false });
    if (error) throw new ApiError(500, error.message);
    return jsonResponse(200, { shares: data || [] });
  }
  const body = await readJson(req);
  const token = randomShareToken();
  const expires = cleanDate(body.expires_on);
  const { data, error } = await adminClient().from("passport_share_tokens").insert({
    golfer_id: golferId,
    token_hash: await sha256Hex(token),
    label: cleanNullableString(body.label),
    created_by: user.id,
    expires_at: expires ? `${expires}T23:59:59.999Z` : null,
  }).select("id,label,expires_at,created_at").single();
  if (error) throw new ApiError(500, error.message);
  return jsonResponse(201, {
    share: {
      ...data,
      token,
      url: `${optionalEnv("JGP_SITE_URL") || "https://juniorgolfpassport.com"}/passport/?share=${
        encodeURIComponent(token)
      }`,
    },
  });
}

async function handleRevokeShare(req: Request, golferId: string, shareId: string) {
  const { user } = await requireReadyUser(req);
  await requireEditableGolfer(user.id, golferId);
  const { error } = await adminClient().from("passport_share_tokens")
    .update({ revoked_at: new Date().toISOString() }).eq("id", shareId).eq("golfer_id", golferId);
  if (error) throw new ApiError(500, error.message);
  return jsonResponse(200, { revoked: true });
}

// Range-day links are independent of passport visibility and passport tokens.
// Accept the secret in the POST body so it stays out of request URLs.
function liveLink(link: { revoked_at: string | null; expires_at: string | null } | null) {
  return link && !link.revoked_at && (!link.expires_at || Date.parse(link.expires_at) > Date.now());
}

async function savedGrant(req: Request, id: string) {
  const { user } = await requireReadyUser(req);
  const { data } = await adminClient().from("saved_shares")
    .select("passport_id,range_id").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!data) throw new ApiError(404, "Saved link unavailable");
  if (data.passport_id) {
    const { data: link } = await adminClient().from("passport_share_tokens")
      .select("golfer_id,revoked_at,expires_at").eq("id", data.passport_id).maybeSingle();
    if (liveLink(link)) return { golferId: link!.golfer_id };
  } else {
    const { data: link } = await adminClient().from("range_links")
      .select("day_id,revoked_at,expires_at").eq("id", data.range_id).maybeSingle();
    if (liveLink(link)) return { dayId: link!.day_id, expires: link!.expires_at };
  }
  throw new ApiError(404, "Saved link is expired or revoked");
}

async function handleSavedShares(req: Request, id?: string) {
  const db = adminClient();
  if (id && req.method === "GET") {
    const grant = await savedGrant(req, id);
    if (!grant.golferId) throw new ApiError(404, "Passport unavailable");
    const { data } = await db.from("golfers").select(
      "id,slug,display_name,headline,bio,home_state,passport_mode",
    )
      .eq("id", grant.golferId).maybeSingle();
    if (!data) throw new ApiError(404, "Passport unavailable");
    return jsonResponse(200, await passportBundle(req, data, false));
  }
  const { user } = await requireReadyUser(req);
  if (id && req.method === "DELETE") {
    const { error } = await db.from("saved_shares").delete().eq("id", id).eq("user_id", user.id);
    if (error) throw new ApiError(503, "Could not remove this link");
    return jsonResponse(200, { removed: true });
  }
  if (!id && req.method === "POST") {
    const body = await readJson(req);
    const token = limitedString(body.token, 256, "Link");
    const range = body.kind === "range";
    const { data: grant } = await db.from(range ? "range_links" : "passport_share_tokens")
      .select("id,revoked_at,expires_at").eq("token_hash", await sha256Hex(token)).maybeSingle();
    if (!grant || !liveLink(grant)) throw new ApiError(404, "Link expired or unavailable");
    const column = range ? "range_id" : "passport_id";
    const { error } = await db.from("saved_shares").upsert(
      { user_id: user.id, [column]: grant.id },
      { onConflict: "user_id," + column, ignoreDuplicates: true },
    );
    if (error) throw new ApiError(503, "Could not save this link");
    return jsonResponse(200, { saved: true });
  }
  if (!id && req.method === "GET") {
    const { data, error } = await db.from("saved_shares").select(
      "id,passport_share_tokens(revoked_at,expires_at,golfers(display_name)),range_links(revoked_at,expires_at,range_days(played_on,golfers(display_name)))",
    ).eq("user_id", user.id).order("created_at", { ascending: false });
    if (error) throw new ApiError(503, "Could not load saved links");
    type Saved = {
      id: string;
      passport_share_tokens: null | {
        revoked_at: string | null;
        expires_at: string | null;
        golfers: { display_name: string };
      };
      range_links: null | {
        revoked_at: string | null;
        expires_at: string;
        range_days: { played_on: string; golfers: { display_name: string } };
      };
    };
    const saved = [];
    for (const row of data as unknown as Saved[]) {
      const p = row.passport_share_tokens, r = row.range_links;
      if (p && liveLink(p)) {
        saved.push({
          id: row.id,
          kind: "passport",
          title: p.golfers.display_name,
          expires_at: p.expires_at,
        });
      }
      if (r && liveLink(r)) {
        saved.push({
          id: row.id,
          kind: "range",
          title: r.range_days.golfers.display_name + " · " + r.range_days.played_on,
          expires_at: r.expires_at,
        });
      }
    }
    return jsonResponse(200, { saved });
  }
  throw new ApiError(404, "Not found");
}

async function handleCoursePhoto(req: Request, postId: string) {
  const db = adminClient();
  const body = await readJson(req);
  const { data: post } = await db.from("memories").select("course_id,golfer_id,publication_status")
    .eq("id", postId).maybeSingle();
  const unavailable = new ApiError(404, "Course photo unavailable");
  if (!post?.course_id) throw unavailable;
  const { data: golfer } = await db.from("golfers").select("passport_mode").eq("id", post.golfer_id)
    .maybeSingle();
  const shared = post.publication_status === "shared";
  let allowed = shared && golfer?.passport_mode === "public";
  if (!allowed && shared && body.share) {
    allowed = (await activeShareToken(cleanString(body.share)))?.golfer_id === post.golfer_id;
  }
  if (!allowed && shared && body.saved) {
    allowed = (await savedGrant(req, cleanString(body.saved))).golferId === post.golfer_id;
  }
  if (!allowed) {
    allowed = await canEditGolfer((await optionalUser(req))?.id || null, post.golfer_id);
  }
  if (!allowed) throw unavailable;
  const key = googleKey();
  const { data: course } = await db.from("courses").select(
    "name,city,state,country,source_place_id,verification_source",
  )
    .eq("id", post.course_id).maybeSingle();
  if (!key || !course?.name) throw unavailable;
  const placeId = course.verification_source === "google_places" && course.source_place_id;
  if (!placeId && (!course.city || !course.state)) throw unavailable;
  const { data: permitted } = await db.rpc("reserve_course_photo", {
    daily_limit: Number(optionalEnv("JGP_COURSE_PHOTO_LIMIT") || 100),
  });
  if (!permitted) throw unavailable;
  const places = "https://places.googleapis.com/v1/places";
  const signal = AbortSignal.timeout(7500);
  const fields = "photos,attributions,googleMapsUri";
  // Distinguish provider failures after access is checked without returning upstream data.
  const noPhoto = (code: string) => jsonResponse(404, { error: "Course photo unavailable", code });
  try {
    // Ask only for the course. No junior, dates, share IDs or story text go to Google.
    const response = placeId
      ? await fetch(places + "/" + encodeURIComponent(placeId), {
        signal,
        headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": fields },
      })
      : await fetch(places + ":searchText", {
        method: "POST",
        signal,
        headers: {
          "X-Goog-Api-Key": key,
          "Content-Type": "application/json",
          "X-Goog-FieldMask":
            "places.photos,places.attributions,places.displayName,places.formattedAddress,places.googleMapsUri",
        },
        body: JSON.stringify({
          textQuery: [course.name, course.city, course.state, course.country].filter(Boolean).join(
            ", ",
          ),
          pageSize: 1,
        }),
      });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      const reason = String(failure.error?.details?.[0]?.reason || "");
      const message = String(failure.error?.message || "");
      // Only expose generic configuration categories, never upstream text, IDs or credentials.
      const category = /leaked|compromised|revoked/i.test(message)
        ? "revoked"
        : /blocked|not authorized|restricted|not allowed/i.test(message)
        ? "restricted"
        : /invalid|expired|not valid/i.test(message)
        ? "invalid"
        : /billing/i.test(message)
        ? "billing"
        : /^(API_KEY_[A-Z_]+|BILLING_DISABLED|SERVICE_DISABLED|CONSUMER_INVALID|RATE_LIMIT_EXCEEDED)$/
            .test(reason)
        ? reason
        : /referre?r/i.test(message)
        ? "referrer"
        : /disabled/i.test(message)
        ? "disabled"
        : String(response.status);
      return noPhoto("details_" + category);
    }
    const payload = await response.json();
    const place = placeId ? payload : payload.places?.[0];
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (
      !placeId && (!place || normalize(place.displayName?.text || "") !== normalize(course.name) ||
        !normalize(place.formattedAddress || "").includes(normalize(course.city)))
    ) return noPhoto("unmatched");
    type Photo = {
      name: string;
      widthPx: number;
      heightPx: number;
      googleMapsUri: string;
      authorAttributions?: { displayName: string; uri: string; photoUri: string }[];
    };
    const photos: Photo[] = place.photos || [];
    const photo = photos.find((p) => p.widthPx > p.heightPx && p.googleMapsUri) || photos[0];
    if (!photo) return noPhoto("no_photos");
    if (!/^places\/[\w-]+\/photos\/[\w.=-]+$/.test(photo.name)) return noPhoto("format");
    const source = photo.googleMapsUri || place.googleMapsUri;
    if (!source) return noPhoto("missing_source");
    const result = await fetch(
      "https://places.googleapis.com/v1/" + photo.name +
        "/media?maxWidthPx=960&skipHttpRedirect=true",
      { signal, headers: { "X-Goog-Api-Key": key } },
    );
    if (!result.ok) return noPhoto("media_" + result.status);
    const { photoUri } = await result.json();
    if (!photoUri) return noPhoto("missing_url");
    const out = jsonResponse(200, {
      url: photoUri,
      source,
      authors: photo.authorAttributions || [],
      providers: place.attributions || [],
    });
    out.headers.set("cache-control", "private, no-store");
    return out;
  } catch {
    return noPhoto(signal.aborted ? "timeout" : "network");
  }
}

async function handleRangeReview(req: Request) {
  const body = await readJson(req);
  const db = adminClient();
  const unavailable = new ApiError(404, "Range day unavailable or link expired");
  let dayId = cleanString(body.id);
  let lifetime = 300;
  const guest = "token" in body || "saved" in body;
  if (body.saved) {
    const grant = await savedGrant(req, cleanString(body.saved));
    if (!grant.dayId) throw unavailable;
    dayId = grant.dayId;
    lifetime = Math.min(lifetime, Math.floor((Date.parse(grant.expires) - Date.now()) / 1000));
    if (lifetime < 1) throw unavailable;
  } else if (guest) {
    const token = cleanString(body.token);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) throw unavailable;
    const { data: link, error } = await db.from("range_links")
      .select("day_id,expires_at").eq("token_hash", await sha256Hex(token))
      .is("revoked_at", null).maybeSingle();
    if (error) throw new ApiError(503, "Couldn't check this link");
    if (!link) throw unavailable;
    lifetime = Math.min(lifetime, Math.floor((Date.parse(link.expires_at) - Date.now()) / 1000));
    if (lifetime < 1) throw unavailable;
    dayId = link.day_id;
  } else {
    await requireRangeEditor(req, dayId);
  }
  const { data: day, error } = await db.from("range_days")
    .select("report,media").eq("id", dayId).maybeSingle();
  if (error) throw new ApiError(503, "Couldn't load the session");
  if (!day) throw unavailable;

  const files = day.media as string[];
  if (files.some((file) => !/^[a-zA-Z0-9_-]+\.(jpg|mp4|png)$/.test(file))) {
    throw new ApiError(500, "Invalid session files");
  }
  const media: Record<string, string> = {};
  if (files.length) {
    const { data: urls, error } = await db.storage.from("range-days")
      .createSignedUrls(files.map((file) => `${dayId}/${file}`), lifetime);
    if (error) throw new ApiError(503, "Couldn't open session media");
    for (const item of urls || []) {
      const url = clientFacingSignedUrl(item.signedUrl ?? undefined, req);
      if (url && item.path) media[item.path.split("/")[1]] = url;
    }
  }
  let links;
  if (!guest) {
    const result = await db.from("range_links").select("id,label,created_at,expires_at")
      .eq("day_id", dayId).is("revoked_at", null).gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    if (result.error) throw new ApiError(503, "Couldn't load active links");
    links = result.data;
  }
  const response = jsonResponse(200, { report: day.report, media, lifetime, links });
  response.headers.set("cache-control", "private, no-store");
  return response;
}

async function requireRangeEditor(req: Request, dayId: string) {
  const { user } = await requireReadyUser(req);
  const { data: day } = await adminClient().from("range_days")
    .select("golfer_id").eq("id", dayId).maybeSingle();
  if (!day) throw new ApiError(404, "Range day unavailable");
  await requireEditableGolfer(user.id, day.golfer_id);
}

async function handleRangeLink(req: Request, dayId: string, revokeId?: string) {
  await requireRangeEditor(req, dayId);
  const links = adminClient().from("range_links");
  if (revokeId) {
    const { data, error } = await links.update({ revoked_at: new Date().toISOString() })
      .eq("id", revokeId).eq("day_id", dayId).select("id").maybeSingle();
    if (error || !data) throw new ApiError(404, "Link unavailable");
    return jsonResponse(200, { revoked: true });
  }
  const body = await readJson(req);
  const token = randomShareToken();
  const { data, error } = await links.insert({
    day_id: dayId,
    label: limitedString(body.label, 60, "Label", "Range day"),
    token_hash: await sha256Hex(token),
  }).select("id,label,created_at,expires_at").single();
  if (error) throw new ApiError(503, "Couldn't create the link");
  return jsonResponse(201, { link: data, token });
}

async function handlePhotoAsset(req: Request, photoId: string) {
  const { data: photo, error } = await adminClient().from("photos")
    .select("golfer_id,post_id,linked_type,storage_path,visibility,is_approved").eq("id", photoId)
    .maybeSingle();
  if (error) throw new ApiError(500, error.message);
  if (!photo) throw new ApiError(404, "Photo not found");
  const { data: golfer } = await adminClient().from("golfers").select("passport_mode")
    .eq("id", photo.golfer_id).maybeSingle();
  const photoCanBeShared = photo.is_approved &&
    ["public", "unlisted"].includes(cleanString(photo.visibility));
  let published = photo.linked_type === "golfer" && photoCanBeShared;
  if (photo.post_id) {
    const { data: post } = await adminClient().from("memories").select("publication_status")
      .eq("id", photo.post_id).maybeSingle();
    published = photoCanBeShared && post?.publication_status === "shared";
  }
  const token = cleanString(new URL(req.url).searchParams.get("share"));
  const share = token ? await activeShareToken(token) : null;
  const owner = await canEditGolfer((await optionalUser(req))?.id || null, photo.golfer_id);
  const allowed = published &&
      (golfer?.passport_mode === "public" || share?.golfer_id === photo.golfer_id) ||
    owner;
  if (!allowed) throw new ApiError(404, "Photo not found");
  const { data: blob, error: downloadError } = await adminClient().storage.from(photoBucket)
    .download(photo.storage_path);
  if (downloadError || !blob) throw new ApiError(404, "Photo not found");
  return new Response(blob, {
    headers: {
      ...corsHeaders,
      "content-type": blob.type || "image/jpeg",
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}

async function route(req: Request) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const pathname = url.pathname.replace(/^\/passport-api/, "") || "/";

  if (req.method === "GET" && pathname === "/features") return handleFeatures();
  const saved = pathname.match(/^\/saved(?:\/([a-f\d-]+))?$/);
  if (saved) return handleSavedShares(req, saved[1]);
  const coursePhoto = pathname.match(/^\/posts\/([a-f\d-]+)\/course-photo$/);
  if (coursePhoto && req.method === "POST") return handleCoursePhoto(req, coursePhoto[1]);
  if (req.method === "POST" && pathname === "/range-days/review") return handleRangeReview(req);
  const rangeLink = pathname.match(/^\/range-days\/([\da-f-]+)\/links(?:\/([\da-f-]+)\/revoke)?$/);
  if (req.method === "POST" && rangeLink) {
    return handleRangeLink(req, rangeLink[1], rangeLink[2]);
  }
  if (req.method === "GET" && pathname === "/passports") return handlePassportDirectory();
  const sharedPassportMatch = pathname.match(/^\/passports\/share\/([^/]+)$/);
  if (req.method === "GET" && sharedPassportMatch) {
    return handlePassportByShare(req, decodeURIComponent(sharedPassportMatch[1]));
  }
  const passportMatch = pathname.match(/^\/passports\/([^/]+)$/);
  if (req.method === "GET" && passportMatch) {
    return handlePassportBySlug(req, passportMatch[1]);
  }
  const mediaPhotoMatch = pathname.match(/^\/media\/photos\/([^/]+)$/);
  if (req.method === "GET" && mediaPhotoMatch) return handlePhotoAsset(req, mediaPhotoMatch[1]);
  if (req.method === "GET" && pathname === "/me") return handleMe(req);
  if (req.method === "PATCH" && pathname === "/me") return handleUpdateMe(req);
  if (
    req.method === "POST" &&
    ["/me/password", "/me/password-updated"].includes(pathname)
  ) {
    return handleUpdatePassword(req);
  }
  if (req.method === "GET" && pathname === "/dashboard/golfers") return handleDashboardGolfers(req);
  const dashboardEntriesMatch = pathname.match(/^\/dashboard\/golfers\/([^/]+)\/entries$/);
  if (req.method === "GET" && dashboardEntriesMatch) {
    return handleDashboardEntries(req, dashboardEntriesMatch[1]);
  }
  if (req.method === "POST" && pathname === "/golfers") return handleCreateGolfer(req);
  const profilePhotoMatch = pathname.match(/^\/golfers\/([^/]+)\/profile-photo$/);
  if (req.method === "PUT" && profilePhotoMatch) {
    return handleReplaceProfilePhoto(req, profilePhotoMatch[1]);
  }
  const golferMatch = pathname.match(/^\/golfers\/([^/]+)$/);
  if (req.method === "PATCH" && golferMatch) return handleUpdateGolfer(req, golferMatch[1]);

  const publicGolferMatch = pathname.match(/^\/golfers\/([^/]+)\/public$/);
  if (req.method === "GET" && publicGolferMatch) {
    return handlePublicGolfer(req, publicGolferMatch[1].toLowerCase());
  }

  if (req.method === "POST" && pathname === "/posts") return handleCreatePost(req);
  const postMatch = pathname.match(/^\/posts\/([^/]+)$/);
  if (req.method === "PATCH" && postMatch) return handleUpdatePost(req, postMatch[1]);
  if (req.method === "DELETE" && postMatch) return handleDeletePost(req, postMatch[1]);
  const publishMatch = pathname.match(/^\/posts\/([^/]+)\/(publish|unpublish)$/);
  if (req.method === "POST" && publishMatch) {
    return handlePublishPost(req, publishMatch[1], publishMatch[2] === "publish");
  }
  const stampsMatch = pathname.match(/^\/posts\/([^/]+)\/stamps$/);
  if (req.method === "PUT" && stampsMatch) return handleReplaceStamps(req, stampsMatch[1]);
  const shareTokensMatch = pathname.match(/^\/passports\/([^/]+)\/share-tokens$/);
  if (shareTokensMatch && ["GET", "POST"].includes(req.method)) {
    return handleShareTokens(req, shareTokensMatch[1]);
  }
  const revokeShareMatch = pathname.match(
    /^\/passports\/([^/]+)\/share-tokens\/([^/]+)\/revoke$/,
  );
  if (req.method === "POST" && revokeShareMatch) {
    return handleRevokeShare(req, revokeShareMatch[1], revokeShareMatch[2]);
  }

  const entryMatch = pathname.match(/^\/entries\/([^/]+)\/([^/]+)$/);
  if (entryMatch && req.method === "PATCH") {
    return handleUpdateEntry(req, entryMatch[1], entryMatch[2]);
  }
  if (entryMatch && req.method === "DELETE") {
    return handleDeleteEntry(req, entryMatch[1], entryMatch[2]);
  }

  if (req.method === "POST" && pathname === "/courses") return handleCreateCourse(req);
  if (req.method === "POST" && pathname === "/courses/lookup") return handleLookupCourse(req);
  if (req.method === "POST" && pathname === "/rounds") return handleCreateRound(req);
  if (req.method === "POST" && pathname === "/memories") return handleCreateMemory(req);
  if (req.method === "POST" && pathname === "/achievements") return handleCreateAchievement(req);
  if (req.method === "POST" && pathname === "/tournaments") return handleCreateTournament(req);
  if (req.method === "POST" && pathname === "/goals") return handleCreateGoal(req);
  if (req.method === "POST" && pathname === "/photos") return handleCreatePhoto(req);
  if (req.method === "POST" && pathname === "/ai/parse-pasted-result") {
    return handleParsePastedResult(req);
  }
  if (req.method === "POST" && pathname === "/ai/draft-entry") return handleDraftEntry(req);

  throw new ApiError(404, "Not found");
}

Deno.serve(async (req) => {
  try {
    return await route(req);
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Unexpected error";
    return jsonResponse(status, { error: message });
  }
});
