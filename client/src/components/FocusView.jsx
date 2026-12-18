import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDue } from "../../../shared/dueDates.js";
import { formatMinutes } from "../../../shared/format.js";

const canPopOut = typeof window !== "undefined" && "documentPictureInPicture" in window;

// Copies the page's styles into the picture-in-picture window so the task looks the same there.
function copyStyles(targetDoc) {
  for (const sheet of document.styleSheets) {
    try {
      const style = targetDoc.createElement("style");
      style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      targetDoc.head.appendChild(style);
    } catch {
      // Rules of a cross-origin sheet can't be read: link to it instead.
      if (sheet.href) {
        const link = targetDoc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  }
}

function FocusContent({ task, compact, onDone, onClose, onPopOut }) {
  const due = formatDue(task.dueDate);
  return (
    <div className={`focus-content priority-${task.priority} ${compact ? "focus-pip" : ""}`}>
      <div className="result-card-header">
        <span className={`badge badge-${task.priority}`}>{task.priority}</span>
        {due && <span className={`badge badge-due badge-due-${due.tone}`}>{due.label}</span>}
        {task.estimatedMinutes && <span className="badge badge-time">~{formatMinutes(task.estimatedMinutes)}</span>}
      </div>
      <h2 className="focus-title">{task.title}</h2>
      {task.tags?.length > 0 && (
        <div className="task-item-meta">
          {task.tags.map((tag) => (
            <span key={tag} className="tag-pill">
              {tag}
            </span>
          ))}
        </div>
      )}
      {task.notes && <p className="focus-notes">{task.notes}</p>}

      <div className="focus-actions">
        <button className="btn btn-primary btn-large" onClick={onDone} autoFocus>
          ✓ Did This
        </button>
        <button className="btn btn-secondary" onClick={onClose}>
          Back
        </button>
        {onPopOut && (
          <button className="btn btn-ghost" onClick={onPopOut} title="Keep this task on top of your other windows">
            ⧉ Pop out
          </button>
        )}
      </div>
    </div>
  );
}

// Shows only the task being worked on, full screen or in a floating always-on-top window,
// until the user says they did it or goes back.
export default function FocusView({ task, onDone, onClose }) {
  const dialogRef = useRef(null);
  const [pipWindow, setPipWindow] = useState(null);
  const closingOurselves = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pipWindow) {
      if (dialog.open) dialog.close();
    } else if (!dialog.open) {
      dialog.showModal();
    }
  }, [pipWindow]);

  // Close any floating window when this view goes away.
  useEffect(() => {
    if (!pipWindow) return undefined;
    const handleHide = () => {
      if (!closingOurselves.current) onCloseRef.current();
    };
    pipWindow.addEventListener("pagehide", handleHide);
    return () => {
      pipWindow.removeEventListener("pagehide", handleHide);
      closingOurselves.current = true;
      pipWindow.close();
    };
  }, [pipWindow]);

  async function handlePopOut() {
    try {
      const win = await window.documentPictureInPicture.requestWindow({ width: 380, height: 320 });
      copyStyles(win.document);
      win.document.title = task.title;
      win.document.body.classList.add("focus-pip-body");
      setPipWindow(win);
    } catch (err) {
      console.error("Couldn't open the pop-out window", err);
    }
  }

  function handleCancel(e) {
    e.preventDefault();
    onClose();
  }

  return (
    <>
      <dialog ref={dialogRef} className="focus-dialog" onCancel={handleCancel} aria-label={`Focus: ${task.title}`}>
        {!pipWindow && (
          <FocusContent task={task} onDone={onDone} onClose={onClose} onPopOut={canPopOut ? handlePopOut : null} />
        )}
      </dialog>
      {pipWindow &&
        createPortal(<FocusContent task={task} compact onDone={onDone} onClose={onClose} />, pipWindow.document.body)}
    </>
  );
}
