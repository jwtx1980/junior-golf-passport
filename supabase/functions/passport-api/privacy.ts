export type JsonRecord = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function number(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function requestApiBase(requestUrl: string) {
  const url = new URL(requestUrl);
  if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    url.protocol = "https:";
  }
  return `${url.origin}/passport-api`;
}

export function safeGolfer(row: JsonRecord) {
  return {
    id: text(row.id),
    slug: text(row.slug),
    display_name: text(row.display_name),
    headline: text(row.headline),
    bio: text(row.bio),
    home_state: text(row.home_state),
    passport_mode: text(row.passport_mode) || "private",
  };
}

export function safeCourse(row: JsonRecord | null | undefined) {
  if (!row) return null;
  return {
    id: text(row.id),
    name: text(row.name),
    city: text(row.city),
    state: text(row.state),
    country: text(row.country),
    latitude: number(row.latitude),
    longitude: number(row.longitude),
    photo_url: text(row.photo_url),
    verification_status: text(row.verification_status),
  };
}

export function safePost(row: JsonRecord) {
  const course = row.courses && typeof row.courses === "object"
    ? safeCourse(row.courses as JsonRecord)
    : null;
  return {
    id: text(row.id),
    title: text(row.title),
    story: text(row.story),
    played_on: text(row.played_on),
    entry_type: text(row.entry_type) || "memory",
    tags: Array.isArray(row.tags)
      ? row.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 12)
      : [],
    publication_status: text(row.publication_status) || "draft",
    published_at: text(row.published_at),
    course,
  };
}

export function safePhoto(row: JsonRecord, apiBase: string, shareToken?: string | null) {
  const id = text(row.id);
  const query = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
  const signedUrl = text(row.signed_url);
  return {
    id,
    caption: text(row.caption),
    linked_type: text(row.linked_type),
    post_id: text(row.post_id) || text(row.linked_id),
    is_cover: Boolean(row.is_cover),
    display_order: number(row.display_order) || 0,
    width: number(row.width),
    height: number(row.height),
    image_url: id ? `${apiBase}/media/photos/${id}${query}` : null,
    ...(signedUrl ? { signed_url: signedUrl } : {}),
  };
}

export function safeAchievement(row: JsonRecord) {
  return {
    id: text(row.id),
    post_id: text(row.post_id),
    title: text(row.title),
    achievement_type: text(row.achievement_type),
    achieved_on: text(row.achieved_on),
    value: text(row.value),
    story: text(row.story),
  };
}

export function safeGoal(row: JsonRecord) {
  return {
    id: text(row.id),
    title: text(row.title),
    description: text(row.description),
    progress_label: text(row.progress_label),
    status: text(row.status),
    sort_order: number(row.sort_order) || 0,
  };
}

export function safeStamp(row: JsonRecord) {
  return {
    id: text(row.id),
    post_id: text(row.post_id),
    stamp_type: text(row.stamp_type),
    label: text(row.label),
    achievement_id: text(row.achievement_id),
    x_percent: number(row.x_percent),
    y_percent: number(row.y_percent),
    scale: number(row.scale),
    rotation: number(row.rotation),
    layer_order: number(row.layer_order) || 0,
    is_visible: Boolean(row.is_visible),
  };
}

export function safeRound(row: JsonRecord | null | undefined) {
  if (!row) return null;
  return {
    played_on: text(row.played_on),
    score: number(row.score),
    holes: number(row.holes),
    tees: text(row.tees),
    story: text(row.story),
  };
}

export function safeTournament(row: JsonRecord | null | undefined) {
  if (!row) return null;
  return {
    event_name: text(row.event_name),
    played_on: text(row.played_on),
    division: text(row.division),
    score: text(row.score),
    finish: text(row.finish),
    result_url: text(row.result_url),
    story: text(row.story),
  };
}
