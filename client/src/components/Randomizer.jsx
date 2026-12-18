import { useEffect, useMemo, useRef, useState } from "react";
import { formatDue } from "../../../shared/dueDates.js";
import { formatMinutes } from "../../../shared/format.js";
import { weightedPick } from "../../../shared/pick.js";
import { isReady, snoozeEnd } from "../../../shared/taskRules.js";
import FocusView from "./FocusView.jsx";
import TaskForm from "./TaskForm.jsx";

const PRIORITIES = ["high", "medium", "low"];

const SNOOZE_CHOICES = [
  { option: "1h", label: "1 hour" },
  { option: "tonight", label: "Tonight" },
  { option: "tomorrow", label: "Tomorrow" },
  { option: "next-week", label: "Next week" },
];

// Delay (ms) before each successive flicker step during the spin — increasing values
// create the slot-machine deceleration feel.
const SPIN_DELAYS = [70, 70, 80, 90, 100, 120, 140, 170, 200, 240, 290, 350, 420];

function minutesUntil(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;

  const now = new Date();
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);

  return Math.round((target - now) / 60000);
}

export default function Randomizer({ tasks, onUpdate }) {
  const [selectedPriorities, setSelectedPriorities] = useState(new Set(PRIORITIES));
  const [selectedTags, setSelectedTags] = useState(new Set());
  const [timeMode, setTimeMode] = useState("none"); // "none" | "have" | "deadline"
  const [minutesHave, setMinutesHave] = useState("");
  const [deadline, setDeadline] = useState("");
  const [pickedId, setPickedId] = useState(null);
  const [emptyNotice, setEmptyNotice] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [spinDisplay, setSpinDisplay] = useState(null);
  const [spinTick, setSpinTick] = useState(0);
  const [justLanded, setJustLanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [focusing, setFocusing] = useState(false);
  const spinTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current);
    };
  }, []);

  const allTags = useMemo(() => {
    const set = new Set();
    tasks.forEach((t) => t.tags?.forEach((tag) => set.add(tag)));
    return Array.from(set).sort();
  }, [tasks]);

  const availableMinutes = useMemo(() => {
    if (timeMode === "have") {
      const n = Number(minutesHave);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    if (timeMode === "deadline") {
      return minutesUntil(deadline);
    }
    return null;
  }, [timeMode, minutesHave, deadline]);

  const filtered = useMemo(() => {
    const tasksById = new Map(tasks.map((t) => [t.id, t]));
    return tasks.filter((t) => {
      if (t.completed) return false;
      if (!isReady(t, tasksById)) return false;
      if (!selectedPriorities.has(t.priority)) return false;
      if (selectedTags.size > 0) {
        const hasMatch = t.tags?.some((tag) => selectedTags.has(tag));
        if (!hasMatch) return false;
      }
      if (availableMinutes != null && t.estimatedMinutes != null) {
        if (t.estimatedMinutes > availableMinutes) return false;
      }
      return true;
    });
  }, [tasks, selectedPriorities, selectedTags, availableMinutes]);

  const picked = pickedId ? tasks.find((t) => t.id === pickedId) : null;
  const pickedDue = picked ? formatDue(picked.dueDate) : null;

  function togglePriority(p) {
    setSelectedPriorities((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  }

  function toggleTag(tag) {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  function pickFrom(pool) {
    if (spinning) return;
    setEditing(false);
    setSnoozing(false);
    setFocusing(false);

    if (pool.length === 0) {
      setPickedId(null);
      setEmptyNotice(true);
      return;
    }
    setEmptyNotice(false);
    setPickedId(null);

    const final = weightedPick(pool);
    const sequence = [];
    for (let i = 0; i <= SPIN_DELAYS.length; i++) {
      sequence.push(i === SPIN_DELAYS.length ? final : pool[Math.floor(Math.random() * pool.length)]);
    }

    setSpinning(true);
    setSpinDisplay(sequence[0]);
    setSpinTick((t) => t + 1);

    let idx = 0;
    const tick = () => {
      idx += 1;
      setSpinDisplay(sequence[idx]);
      setSpinTick((t) => t + 1);

      if (idx === sequence.length - 1) {
        setSpinning(false);
        setSpinDisplay(null);
        setPickedId(final.id);
        setJustLanded(true);
        return;
      }
      spinTimeoutRef.current = setTimeout(tick, SPIN_DELAYS[idx]);
    };
    spinTimeoutRef.current = setTimeout(tick, SPIN_DELAYS[0]);
  }

  function handlePick() {
    pickFrom(filtered);
  }

  function handleReroll() {
    const pool = filtered.filter((t) => t.id !== pickedId);
    pickFrom(pool.length > 0 ? pool : filtered);
  }

  // Opens the focus view; the task is only completed from there, with "Did This".
  function handleDoThis() {
    if (!picked || spinning) return;
    setSnoozing(false);
    setFocusing(true);
  }

  function handleDidThis() {
    if (!picked) return;
    onUpdate(picked.id, { completed: true });
    setFocusing(false);
    setPickedId(null);
    setEditing(false);
  }

  function handleNotNow() {
    if (spinning) return;
    setPickedId(null);
    setEditing(false);
    setSnoozing(false);
    setFocusing(false);
  }

  // Hides the task from picks until the chosen time, so "not now" sticks.
  function handleSnooze(option) {
    if (!picked || spinning) return;
    onUpdate(picked.id, { snoozedUntil: snoozeEnd(option).toISOString() });
    handleNotNow();
  }

  const deadlineInvalid = timeMode === "deadline" && deadline && availableMinutes == null;

  return (
    <div className="randomizer-view">
      <div className="filters">
        <div className="filter-group">
          <span className="filter-label">Priority</span>
          <div className="filter-chips">
            {PRIORITIES.map((p) => (
              <label key={p} className={`chip chip-${p} ${selectedPriorities.has(p) ? "chip-active" : ""}`}>
                <input
                  type="checkbox"
                  checked={selectedPriorities.has(p)}
                  onChange={() => togglePriority(p)}
                />
                {p}
              </label>
            ))}
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="filter-group">
            <span className="filter-label">Tags (any of selected; none = any tag)</span>
            <div className="filter-chips">
              {allTags.map((tag) => (
                <label key={tag} className={`chip ${selectedTags.has(tag) ? "chip-active" : ""}`}>
                  <input type="checkbox" checked={selectedTags.has(tag)} onChange={() => toggleTag(tag)} />
                  {tag}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="filter-group">
          <span className="filter-label">Time available</span>
          <div className="time-mode">
            <label className={`chip ${timeMode === "none" ? "chip-active" : ""}`}>
              <input type="radio" name="timeMode" checked={timeMode === "none"} onChange={() => setTimeMode("none")} />
              No limit
            </label>
            <label className={`chip ${timeMode === "have" ? "chip-active" : ""}`}>
              <input type="radio" name="timeMode" checked={timeMode === "have"} onChange={() => setTimeMode("have")} />
              I have &nbsp;
              <input
                type="number"
                min="0"
                className="inline-number"
                disabled={timeMode !== "have"}
                value={minutesHave}
                onChange={(e) => setMinutesHave(e.target.value)}
                placeholder="minutes"
              />
              &nbsp; min
            </label>
            <label className={`chip ${timeMode === "deadline" ? "chip-active" : ""}`}>
              <input
                type="radio"
                name="timeMode"
                checked={timeMode === "deadline"}
                onChange={() => setTimeMode("deadline")}
              />
              I need to be done by &nbsp;
              <input
                type="time"
                disabled={timeMode !== "deadline"}
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
          </div>
          {timeMode === "deadline" && deadline && availableMinutes != null && (
            <p className="hint">That's about {formatMinutes(availableMinutes) || `${availableMinutes}m`} from now.</p>
          )}
          {deadlineInvalid && <p className="hint">Couldn't parse that time.</p>}
        </div>
      </div>

      <div className="randomizer-action">
        <button className="btn btn-primary btn-large" onClick={handlePick} disabled={spinning}>
          {spinning ? "🎲 Rolling…" : "🎲 Pick a Task"}
        </button>
        <p className="filter-count">
          {filtered.length} task{filtered.length === 1 ? "" : "s"} match{filtered.length === 1 ? "es" : ""} your
          filters
        </p>
      </div>

      {emptyNotice && !picked && !spinning && (
        <p className="empty-state">No tasks match those filters. Try loosening them up.</p>
      )}

      {spinning && spinDisplay && (
        <div className={`result-card spin-card priority-${spinDisplay.priority}`}>
          <div className="result-card-header">
            <span className={`badge badge-${spinDisplay.priority}`}>{spinDisplay.priority}</span>
          </div>
          <h2 className="result-title spin-flicker" key={spinTick}>
            {spinDisplay.title}
          </h2>
        </div>
      )}

      {!spinning && picked && editing && (
        <div className={`result-card priority-${picked.priority}`}>
          <TaskForm
            initial={picked}
            tasks={tasks}
            onCancel={() => setEditing(false)}
            onSubmit={(updates) => {
              onUpdate(picked.id, updates);
              setEditing(false);
            }}
          />
        </div>
      )}

      {!spinning && picked && !editing && (
        <div
          className={`result-card priority-${picked.priority} ${justLanded ? "landed" : ""}`}
          onAnimationEnd={() => setJustLanded(false)}
        >
          <div className="result-card-header">
            <span className={`badge badge-${picked.priority}`}>{picked.priority}</span>
            {pickedDue && <span className={`badge badge-due badge-due-${pickedDue.tone}`}>{pickedDue.label}</span>}
            {picked.estimatedMinutes && (
              <span className="badge badge-time">~{formatMinutes(picked.estimatedMinutes)}</span>
            )}
          </div>
          <h2 className="result-title">{picked.title}</h2>
          {picked.tags?.length > 0 && (
            <div className="task-item-meta">
              {picked.tags.map((tag) => (
                <span key={tag} className="tag-pill">
                  {tag}
                </span>
              ))}
            </div>
          )}
          {picked.notes && <p className="result-notes">{picked.notes}</p>}

          <div className="result-actions">
            <button className="btn btn-primary" onClick={handleDoThis}>
              ▶ Do this
            </button>
            <button className="btn btn-secondary" onClick={handleReroll}>
              🎲 Reroll
            </button>
            <button className="btn btn-secondary" onClick={() => setEditing(true)}>
              ✎ Edit
            </button>
            <button className="btn btn-secondary" onClick={() => setSnoozing((s) => !s)} aria-expanded={snoozing}>
              💤 Snooze
            </button>
            <button className="btn btn-ghost" onClick={handleNotNow}>
              Not now
            </button>
          </div>
          {snoozing && (
            <div className="snooze-choices">
              <span className="filter-label">Hide it until</span>
              {SNOOZE_CHOICES.map((c) => (
                <button key={c.option} className="btn btn-ghost chip" onClick={() => handleSnooze(c.option)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {focusing && picked && (
        <FocusView task={picked} onDone={handleDidThis} onClose={() => setFocusing(false)} />
      )}
    </div>
  );
}
