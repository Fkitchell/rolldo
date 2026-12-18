import { useMemo, useState } from "react";
import { formatMinutes } from "../../../shared/format.js";
import { formatDueDate } from "../../../shared/taskRules.js";

const RANGES = [
  { days: 1, label: "Today" },
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
];

function dayHeading(key, todayKey, yesterdayKey) {
  if (key === todayKey) return "Today";
  if (key === yesterdayKey) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

// Tasks finished recently, grouped by day. A repeating task shows on the day it was last done,
// even if it has already come back onto the list. "Not done" takes a mistaken completion back.
export default function DoneView({ tasks, onUpdate }) {
  const [days, setDays] = useState(7);

  const { groups, total, minutes } = useMemo(() => {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (days - 1));

    const done = tasks
      .filter((t) => t.completedAt && new Date(t.completedAt) >= since)
      .sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1));

    const byDay = new Map();
    for (const t of done) {
      const key = formatDueDate(new Date(t.completedAt));
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(t);
    }
    return {
      groups: Array.from(byDay.entries()),
      total: done.length,
      minutes: done.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0),
    };
  }, [tasks, days]);

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const todayKey = formatDueDate(today);
  const yesterdayKey = formatDueDate(yesterday);

  return (
    <div className="done-view">
      <div className="filter-chips">
        {RANGES.map((r) => (
          <label key={r.days} className={`chip ${days === r.days ? "chip-active" : ""}`}>
            <input type="radio" name="doneRange" checked={days === r.days} onChange={() => setDays(r.days)} />
            {r.label}
          </label>
        ))}
      </div>

      <p className="done-summary">
        {total === 0
          ? "Nothing finished in this stretch yet."
          : `${total} task${total === 1 ? "" : "s"} done${minutes ? ` · about ${formatMinutes(minutes)} of estimated work` : ""}`}
      </p>

      {groups.map(([key, items]) => (
        <section key={key} className="done-day">
          <h3 className="done-day-heading">
            {dayHeading(key, todayKey, yesterdayKey)} <span className="done-day-count">{items.length}</span>
          </h3>
          <ul className="task-list">
            {items.map((t) => (
              <li key={t.id} className={`task-item done-item priority-${t.priority}`}>
                <span className="done-check" aria-hidden="true">
                  ✓
                </span>
                <div className="task-item-body">
                  <div className="task-item-title-row">
                    <span className="task-item-title">{t.title}</span>
                    {t.estimatedMinutes && <span className="badge badge-time">~{formatMinutes(t.estimatedMinutes)}</span>}
                    {t.recurrence && !t.completed && <span className="badge badge-recurring">🔁 back on the list</span>}
                  </div>
                  <div className="task-item-meta">
                    <span className="task-item-next-due">
                      {new Date(t.completedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </span>
                    {t.tags?.map((tag) => (
                      <span key={tag} className="tag-pill">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="task-item-actions">
                  <button
                    className="btn btn-ghost"
                    onClick={() => onUpdate(t.id, { completed: false })}
                    title="Move back to the list"
                  >
                    Not done
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
