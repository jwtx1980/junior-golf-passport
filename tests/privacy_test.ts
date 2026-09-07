import {
  requestApiBase,
  safeGolfer,
  safePhoto,
  safePost,
  safeRound,
  safeTournament,
} from "../supabase/functions/passport-api/privacy.ts";
import { normalizeAiQuestions, normalizeAiTags } from "../supabase/functions/passport-api/draft.ts";
import { assertEquals, assertFalse } from "jsr:@std/assert@1";

Deno.test("long optional AI text does not reject the complete draft", () => {
  const longTag =
    "This is an entire AI-generated sentence that should never become a scrapbook tag";
  const longQuestion = (
    "Could you confirm whether Painted Hills was the course in Kansas City, Kansas, " +
    "or the course in Kansas City, Missouri, so that the map pin can be verified accurately? "
  ).repeat(3);

  assertEquals(normalizeAiTags(["birdie finish", longTag]), ["birdie finish"]);
  const questions = normalizeAiQuestions([longQuestion]);
  assertEquals(questions.length, 1);
  assertEquals(questions[0].length, 240);
  assertEquals(questions[0].endsWith("…"), true);
});

Deno.test("public golfer allowlist excludes private and account fields", () => {
  const result = safeGolfer({
    id: "golfer-id",
    slug: "kara",
    display_name: "Kara Walker",
    home_state: "Texas",
    passport_mode: "link_only",
    created_by: "private-user",
    exact_home_city: "Paris",
    age: 13,
    email: "private@example.com",
  });
  assertEquals(result.display_name, "Kara Walker");
  assertEquals(result.home_state, "Texas");
  assertFalse("created_by" in result);
  assertFalse("exact_home_city" in result);
  assertFalse("age" in result);
  assertFalse("email" in result);
});

Deno.test("public post allowlist excludes raw notes and creator metadata", () => {
  const result = safePost({
    id: "post-id",
    title: "Kona memory",
    story: "A shared story",
    raw_note: "Private rough note",
    created_by: "private-user",
    golfer_id: "private-linkage",
    publication_status: "shared",
  });
  assertEquals(result.title, "Kona memory");
  assertFalse("raw_note" in result);
  assertFalse("created_by" in result);
  assertFalse("golfer_id" in result);
});

Deno.test("photo response exposes a media URL without a storage path", () => {
  const result = safePhoto({
    id: "photo-id",
    storage_path: "golfer/private/original.jpg",
    signed_url: "https://storage.example.test/signed/photo.jpg?token=temporary",
    uploaded_by: "private-user",
    caption: "After the round",
    post_id: "post-id",
  }, "https://example.test/passport-api");
  assertEquals(result.image_url, "https://example.test/passport-api/media/photos/photo-id");
  assertEquals(
    result.signed_url,
    "https://storage.example.test/signed/photo.jpg?token=temporary",
  );
  assertFalse("storage_path" in result);
  assertFalse("uploaded_by" in result);
});

Deno.test("production media URLs use HTTPS while local development stays HTTP", () => {
  assertEquals(
    requestApiBase("http://project.functions.supabase.co/passport-api/passports/kara"),
    "https://project.functions.supabase.co/passport-api",
  );
  assertEquals(
    requestApiBase("http://127.0.0.1:54321/functions/v1/passport-api/passports/kara"),
    "http://127.0.0.1:54321/passport-api",
  );
});

Deno.test("linked golf details omit row, post, golfer, and creator identifiers", () => {
  const round = safeRound({
    id: "round-id",
    post_id: "post-id",
    golfer_id: "golfer-id",
    created_by: "creator-id",
    played_on: "2026-07-30",
    score: 44,
    holes: 9,
    tees: "Forward",
  });
  const tournament = safeTournament({
    id: "tournament-id",
    post_id: "post-id",
    golfer_id: "golfer-id",
    created_by: "creator-id",
    event_name: "Junior Open",
    finish: "Second",
  });
  for (const result of [round, tournament]) {
    assertFalse("id" in result!);
    assertFalse("post_id" in result!);
    assertFalse("golfer_id" in result!);
    assertFalse("created_by" in result!);
  }
});
