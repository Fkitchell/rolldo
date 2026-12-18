import { useId, useRef, useState } from "react";
import { addTag, suggestTags } from "../tagSuggestions.js";

// Chips for the chosen tags plus a text box whose dropdown offers existing tags,
// filtered as you type. Enter or a click picks a row; a comma adds the typed text.
export default function TagPicker({ value, onChange, allTags, draft, onDraftChange }) {
  const listId = useId();
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const query = draft.trim();
  const suggestions = suggestTags(allTags, value, draft);
  const known = [...allTags, ...value].some((t) => t.toLowerCase() === query.toLowerCase());
  const options = [
    ...suggestions.map((tag) => ({ tag, create: false })),
    ...(query && !known ? [{ tag: query, create: true }] : []),
  ];
  const highlighted = active >= 0 && active < options.length ? active : query ? 0 : -1;
  const showMenu = open && options.length > 0;

  function pick(tag) {
    onChange(addTag(value, tag, allTags));
    onDraftChange("");
    setActive(-1);
  }

  function remove(tag) {
    onChange(value.filter((t) => t !== tag));
    inputRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (options.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((highlighted + step + options.length) % options.length);
    } else if (e.key === "Enter") {
      // Let Enter submit the form only when there's nothing to add.
      if (showMenu && highlighted >= 0) {
        e.preventDefault();
        pick(options[highlighted].tag);
      } else if (query) {
        e.preventDefault();
        pick(query);
      }
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    } else if (e.key === "Escape" && showMenu) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="tag-picker" onClick={() => inputRef.current?.focus()}>
      {value.map((tag) => (
        <span key={tag} className="tag-pill tag-picker-chip">
          {tag}
          <button
            type="button"
            className="tag-picker-chip-remove"
            aria-label={`Remove tag ${tag}`}
            onClick={(e) => {
              e.stopPropagation();
              remove(tag);
            }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        type="text"
        className="tag-picker-input"
        placeholder={value.length ? "" : "home, quick, errand"}
        value={draft}
        role="combobox"
        aria-label="Tags"
        aria-autocomplete="list"
        aria-expanded={showMenu}
        aria-controls={listId}
        aria-activedescendant={showMenu && highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
        onChange={(e) => {
          // Commas (typed or pasted) split off finished tags; the rest stays as the draft.
          const parts = e.target.value.split(",");
          const rest = parts.pop();
          if (parts.length) onChange(parts.reduce((tags, t) => addTag(tags, t, allTags), value));
          onDraftChange(rest);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {showMenu && (
        <ul className="tag-picker-menu" role="listbox" id={listId}>
          {options.map((opt, i) => (
            <li
              key={(opt.create ? "+" : "") + opt.tag}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              className={`tag-picker-option${i === highlighted ? " active" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                pick(opt.tag);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {opt.create ? <>Create “{opt.tag}”</> : opt.tag}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
