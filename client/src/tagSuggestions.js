// Pure helpers behind the tag picker in the task form.

const key = (tag) => tag.toLowerCase();

// Every distinct tag across the tasks, case-insensitively deduped, sorted.
export function collectTags(tasks) {
  const seen = new Map();
  for (const t of tasks) {
    for (const tag of t.tags || []) {
      const trimmed = String(tag).trim();
      if (trimmed && !seen.has(key(trimmed))) seen.set(key(trimmed), trimmed);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

// Existing tags not yet selected that contain the query; prefix matches first.
export function suggestTags(allTags, selected, query) {
  const chosen = new Set(selected.map(key));
  const q = query.trim().toLowerCase();
  const open = allTags.filter((t) => !chosen.has(key(t)) && key(t).includes(q));
  if (!q) return open;
  const prefix = open.filter((t) => key(t).startsWith(q));
  return [...prefix, ...open.filter((t) => !key(t).startsWith(q))];
}

// Add a typed tag, reusing an existing tag's spelling when it matches ignoring case.
export function addTag(selected, raw, allTags = []) {
  const trimmed = String(raw).trim();
  if (!trimmed) return selected;
  if (selected.some((t) => key(t) === key(trimmed))) return selected;
  const existing = allTags.find((t) => key(t) === key(trimmed));
  return [...selected, existing ?? trimmed];
}
