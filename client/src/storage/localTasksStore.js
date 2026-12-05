import { reactivateDueTasks, releaseBlockedBy, sanitizeImportedTasks, sanitizeTaskInput } from "../../../shared/taskRules.js";

const STORAGE_KEY = "rolldo:tasks";
const BACKUP_KEY = "rolldo:tasks:unreadable";

function readTasks() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    // Don't fall back to [] — the next write would wipe the list. Keep a copy and stop instead.
    if (!localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, raw);
    throw new Error(
      `Your saved tasks couldn't be read. A copy was kept under the "${BACKUP_KEY}" storage key; import a backup file to start again.`,
    );
  }
}

function writeTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// The store's functions return promises like the API's, and a read failure rejects.
function settle(fn) {
  try {
    return Promise.resolve(fn());
  } catch (err) {
    return Promise.reject(err);
  }
}

export function getTasks() {
  return settle(() => {
    const tasks = readTasks();
    if (reactivateDueTasks(tasks)) writeTasks(tasks);
    return tasks;
  });
}

export function replaceAllTasks(raw) {
  return settle(() => {
    let tasks;
    try {
      tasks = sanitizeImportedTasks(raw);
    } catch (err) {
      throw new Error(`Couldn't import: ${err.message}`);
    }
    writeTasks(tasks);
    return tasks;
  });
}

export function createTask(task) {
  if (typeof task.title !== "string" || !task.title.trim()) {
    return Promise.reject(new Error("title is required"));
  }
  return settle(() => {
    const tasks = readTasks();
    const fields = sanitizeTaskInput(task);
    const created = {
      id: crypto.randomUUID(),
      ...fields,
      createdAt: new Date().toISOString(),
    };
    tasks.push(created);
    writeTasks(tasks);
    return created;
  });
}

export function updateTask(id, updates) {
  return settle(() => {
    const tasks = readTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error("task not found");

    const wasCompleted = tasks[idx].completed;
    const fields = sanitizeTaskInput(updates, tasks[idx]);
    tasks[idx] = { ...tasks[idx], ...fields };
    if (tasks[idx].completed && !wasCompleted) releaseBlockedBy(tasks, tasks[idx].id);
    writeTasks(tasks);
    return tasks[idx];
  });
}

export function deleteTask(id) {
  return settle(() => {
    const tasks = readTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error("task not found");

    const [removed] = tasks.splice(idx, 1);
    writeTasks(tasks);
    return removed;
  });
}
