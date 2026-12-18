// Task validation, due-date and recurrence rules. Pure ESM with no fs or DOM access,
// shared by the Express API, CLI, MCP server and the browser-only GitHub Pages build.

export const VALID_PRIORITIES = new Set(["high", "medium", "low"]);
export const VALID_FREQUENCIES = new Set(["daily", "weekly", "monthly"]);

function normalizeTag(raw) {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function normalizeTags(rawTags) {
  const seen = new Map();
  for (const raw of rawTags) {
    const normalized = normalizeTag(String(raw));
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) seen.set(key, normalized);
  }
  return Array.from(seen.values());
}

function sanitizeRecurrence(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!VALID_FREQUENCIES.has(raw.frequency)) return null;
  const interval = Number(raw.interval);
  if (!Number.isFinite(interval) || interval < 1) return null;
  return { frequency: raw.frequency, interval: Math.round(interval) };
}

const DUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseDueDate(value) {
  if (typeof value !== "string" || !DUE_DATE_PATTERN.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

export function formatDueDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function sanitizeDueDate(raw) {
  const date = parseDueDate(raw);
  return date ? formatDueDate(date) : null;
}

function sanitizeBlockedBy(raw, ownId) {
  const ids = raw.map((id) => String(id).trim()).filter((id) => id && id !== ownId);
  return Array.from(new Set(ids));
}

// A moment as an ISO string, or null if it isn't a valid date/time.
function sanitizeTimestamp(raw) {
  if (typeof raw !== "string" || !raw) return null;
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function isSnoozed(task, now = new Date()) {
  return Boolean(task.snoozedUntil) && new Date(task.snoozedUntil) > now;
}

// False while the task is snoozed, its start date is in the future, or any task it's blocked by
// is still open. A blocker that no longer exists counts as done.
export function isReady(task, tasksById, today = formatDueDate(new Date()), now = new Date()) {
  if (isSnoozed(task, now)) return false;
  if (task.startDate && task.startDate > today) return false;
  return (task.blockedBy ?? []).every((id) => {
    const blocker = tasksById.get(id);
    return !blocker || blocker.completed;
  });
}

// Drops a just-completed task from everything it was blocking, so a repeating blocker
// doesn't block them again when it comes back. Returns whether anything changed.
export function releaseBlockedBy(tasks, completedId) {
  let changed = false;
  for (const task of tasks) {
    if (task.blockedBy?.includes(completedId)) {
      task.blockedBy = task.blockedBy.filter((id) => id !== completedId);
      changed = true;
    }
  }
  return changed;
}

// `day` lets callers aim for a day-of-month the source date was clamped away from
// (e.g. back to the 31st after a stop on Feb 28).
function addMonthsClamped(date, months, day = date.getDate()) {
  const result = new Date(date);
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const daysInTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, daysInTargetMonth));
  return result;
}

export const SNOOZE_OPTIONS = ["1h", "tonight", "tomorrow", "next-week"];

// When a snooze chosen now should end: an hour from now, 6pm today (or an hour from now if
// it's already evening), the start of tomorrow, or the start of the day a week from now.
export function snoozeEnd(option, now = new Date()) {
  const d = new Date(now);
  switch (option) {
    case "1h":
      d.setHours(d.getHours() + 1);
      return d;
    case "tonight":
      d.setHours(18, 0, 0, 0);
      return d > now ? d : snoozeEnd("1h", now);
    case "tomorrow":
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + 1);
      return d;
    case "next-week":
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + 7);
      return d;
    default:
      return null;
  }
}

export function computeNextDueDate(fromDate, recurrence, anchorDay) {
  const { frequency, interval } = recurrence;
  if (frequency === "daily") {
    const d = new Date(fromDate);
    d.setDate(d.getDate() + interval);
    return d;
  }
  if (frequency === "weekly") {
    const d = new Date(fromDate);
    d.setDate(d.getDate() + interval * 7);
    return d;
  }
  return addMonthsClamped(fromDate, interval, anchorDay);
}

export function reactivateDueTasks(tasks) {
  const now = new Date();
  let changed = false;
  for (const task of tasks) {
    if (task.completed && task.recurrence && task.nextDueAt && new Date(task.nextDueAt) <= now) {
      task.completed = false;
      task.nextDueAt = null;
      task.previousDueDate = null;
      changed = true;
    }
  }
  return changed;
}

export function sanitizeTaskInput(body, existing = {}) {
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : existing.title;
  const priority = VALID_PRIORITIES.has(body.priority) ? body.priority : existing.priority || "medium";
  const tags = Array.isArray(body.tags) ? normalizeTags(body.tags) : existing.tags || [];
  const notes = typeof body.notes === "string" ? body.notes : existing.notes ?? "";

  let estimatedMinutes = existing.estimatedMinutes ?? null;
  if (body.estimatedMinutes === null || body.estimatedMinutes === "") {
    estimatedMinutes = null;
  } else if (body.estimatedMinutes !== undefined) {
    const n = Number(body.estimatedMinutes);
    estimatedMinutes = Number.isFinite(n) && n > 0 ? n : null;
  }

  const blockedBy = Array.isArray(body.blockedBy)
    ? sanitizeBlockedBy(body.blockedBy, existing.id)
    : existing.blockedBy ?? [];
  const startDate = body.startDate !== undefined ? sanitizeDueDate(body.startDate) : existing.startDate ?? null;

  const recurrence =
    body.recurrence !== undefined ? sanitizeRecurrence(body.recurrence) : existing.recurrence ?? null;

  const wasCompleted = existing.completed ?? false;
  const completed = typeof body.completed === "boolean" ? body.completed : wasCompleted;

  // When the task was last finished. Kept when a repeating task comes back, so it still
  // counts as done that day; cleared only when the user marks it not done. An explicit
  // "not done" also clears it on a repeating task that has already come back.
  let completedAt = existing.completedAt ?? null;
  if (completed && !wasCompleted) completedAt = new Date().toISOString();
  else if (!completed && (wasCompleted || body.completed === false)) completedAt = null;

  // Finishing a task ends any snooze on it.
  let snoozedUntil = body.snoozedUntil !== undefined ? sanitizeTimestamp(body.snoozedUntil) : existing.snoozedUntil ?? null;
  if (completed && !wasCompleted) snoozedUntil = null;

  let nextDueAt = existing.nextDueAt ?? null;
  if (!recurrence) {
    nextDueAt = null;
  } else if (completed && !wasCompleted) {
    nextDueAt = computeNextDueDate(new Date(), recurrence).toISOString();
  } else if (!completed) {
    nextDueAt = null;
  }

  const existingDueDate = existing.dueDate ?? null;
  let dueDate = body.dueDate !== undefined ? sanitizeDueDate(body.dueDate) : existingDueDate;
  const dueDateEdited = dueDate !== existingDueDate;

  // The due date from before the last completion, so unchecking can put it back exactly.
  let previousDueDate = existing.previousDueDate ?? null;
  if (!recurrence || dueDateEdited) previousDueDate = null;

  // The day-of-month the user picked, so monthly tasks return to the 31st after a short month.
  let dueAnchorDay = existing.dueAnchorDay ?? null;
  if (!dueDate) dueAnchorDay = null;
  else if (dueDateEdited || dueAnchorDay == null) dueAnchorDay = parseDueDate(dueDate).getDate();

  if (recurrence && dueDate && completed && !wasCompleted) {
    // Roll the deadline forward until it lands on or after the day the task reactivates,
    // so a task finished late doesn't come back already overdue.
    previousDueDate = dueDate;
    const reactivatesOn = new Date(nextDueAt);
    reactivatesOn.setHours(0, 0, 0, 0);
    let next = parseDueDate(dueDate);
    do {
      next = computeNextDueDate(next, recurrence, dueAnchorDay);
    } while (next < reactivatesOn);
    dueDate = formatDueDate(next);
  } else if (!completed && wasCompleted) {
    if (previousDueDate) dueDate = previousDueDate;
    previousDueDate = null;
  }

  return {
    title,
    priority,
    tags,
    notes,
    estimatedMinutes,
    recurrence,
    completed,
    completedAt,
    snoozedUntil,
    nextDueAt,
    dueDate,
    previousDueDate,
    dueAnchorDay,
    blockedBy,
    startDate,
  };
}

// Checks a backup file's contents and returns clean tasks, for replacing the whole list.
// Each task is run through sanitizeTaskInput against itself, so no completion or snooze
// transitions fire; ids are kept when they're unique strings and made up otherwise.
export function sanitizeImportedTasks(raw) {
  if (!Array.isArray(raw)) throw new Error("expected a JSON array of tasks");
  const seenIds = new Set();
  return raw.map((item, i) => {
    if (!item || typeof item !== "object" || typeof item.title !== "string" || !item.title.trim()) {
      throw new Error(`task ${i + 1} has no title`);
    }
    let id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : null;
    if (!id || seenIds.has(id)) id = crypto.randomUUID();
    seenIds.add(id);
    const existing = {
      ...item,
      id,
      completed: item.completed === true,
      completedAt: sanitizeTimestamp(item.completedAt),
      snoozedUntil: sanitizeTimestamp(item.snoozedUntil),
      nextDueAt: sanitizeTimestamp(item.nextDueAt),
      previousDueDate: sanitizeDueDate(item.previousDueDate),
      priority: VALID_PRIORITIES.has(item.priority) ? item.priority : "medium",
      notes: typeof item.notes === "string" ? item.notes : "",
      tags: Array.isArray(item.tags) ? item.tags : [],
      blockedBy: Array.isArray(item.blockedBy) ? item.blockedBy : [],
      dueAnchorDay: Number.isInteger(item.dueAnchorDay) && item.dueAnchorDay >= 1 && item.dueAnchorDay <= 31 ? item.dueAnchorDay : null,
    };
    const fields = sanitizeTaskInput({ ...existing, recurrence: item.recurrence ?? null }, existing);
    return { id, ...fields, createdAt: sanitizeTimestamp(item.createdAt) ?? new Date().toISOString() };
  });
}
