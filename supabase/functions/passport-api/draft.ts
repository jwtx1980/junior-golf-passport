function cleanAiListItem(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeAiTags(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map(cleanAiListItem)
    .filter((tag) => tag.length > 0 && tag.length <= 64)
    .slice(0, 12);
}

export function normalizeAiQuestions(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map(cleanAiListItem)
    .filter(Boolean)
    .map((question) => question.length <= 240 ? question : `${question.slice(0, 239).trimEnd()}…`)
    .slice(0, 12);
}
