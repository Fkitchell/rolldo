import { useEffect, useRef, useState } from "react";
import { getTasks, createTask, updateTask, deleteTask, replaceAllTasks } from "./api.js";
import TaskList from "./components/TaskList.jsx";
import Randomizer from "./components/Randomizer.jsx";
import DoneView from "./components/DoneView.jsx";
import { formatDueDate } from "../../shared/taskRules.js";

const TABS = [
  { id: "list", label: "To-Do List" },
  { id: "random", label: "Randomizer" },
  { id: "done", label: "Done" },
];

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [tab, setTab] = useState("list");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const importInput = useRef(null);

  useEffect(() => {
    // The CLI and MCP server write tasks.json too, so refetch whenever the tab regains focus.
    const refresh = () =>
      getTasks()
        .then(setTasks)
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    const onVisible = () => document.visibilityState === "visible" && refresh();

    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Runs a change, showing any failure in the error banner. Resolves to false if it failed.
  async function attempt(action) {
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  function handleCreate(fields) {
    return attempt(async () => {
      const task = await createTask(fields);
      setTasks((prev) => [...prev, task]);
    });
  }

  function handleUpdate(id, updates) {
    return attempt(async () => {
      const updated = await updateTask(id, updates);
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    });
  }

  function handleDelete(id) {
    const task = tasks.find((t) => t.id === id);
    if (!confirm(`Delete "${task?.title}"?`)) return;
    return attempt(async () => {
      await deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    });
  }

  async function handleExport() {
    // Read fresh rather than from state, so the file includes any CLI/MCP changes too.
    let current;
    try {
      current = await getTasks();
    } catch (e) {
      setError(e.message);
      return;
    }
    const blob = new Blob([JSON.stringify(current, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `rolldo-tasks-${formatDueDate(new Date())}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setError(`${file.name} isn't valid JSON.`);
      return;
    }
    const count = Array.isArray(parsed) ? parsed.length : 0;
    const question = `Replace your ${tasks.length} task(s) with the ${count} in ${file.name}? Export first if you want to keep the current list.`;
    if (!confirm(question)) return;

    await attempt(async () => {
      const imported = await replaceAllTasks(parsed);
      setTasks(imported);
      setNotice(`Imported ${imported.length} task${imported.length === 1 ? "" : "s"}.`);
    });
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>🎲 Rolldo</h1>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "tab-active" : ""} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="app-main">
        {error && <p className="error-banner">{error}</p>}
        {notice && (
          <p className="notice-banner" onClick={() => setNotice(null)} title="Dismiss">
            {notice}
          </p>
        )}
        {loading ? (
          <p className="empty-state">Loading tasks...</p>
        ) : tab === "list" ? (
          <TaskList tasks={tasks} onCreate={handleCreate} onUpdate={handleUpdate} onDelete={handleDelete} />
        ) : tab === "random" ? (
          <Randomizer tasks={tasks} onUpdate={handleUpdate} />
        ) : (
          <DoneView tasks={tasks} onUpdate={handleUpdate} />
        )}
      </main>

      <footer className="app-footer">
        <button className="btn btn-ghost" onClick={handleExport}>
          ⬇ Export backup
        </button>
        <button className="btn btn-ghost" onClick={() => importInput.current?.click()}>
          ⬆ Import backup
        </button>
        <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={handleImportFile} />
      </footer>
    </div>
  );
}
