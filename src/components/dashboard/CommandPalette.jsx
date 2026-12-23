import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { matchEntries } from "./navConfig";
import "../../styles/dashnav.css";

// The jump bar: type a few letters, press Enter, you are there.
// Opened with Ctrl K (Cmd K on a Mac) or by clicking the search box.
function CommandPalette({ pages, actions, recent, onPick, onClose }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const entries = useMemo(
    () => [
      ...pages.map((item) => ({ ...item, type: "page" })),
      ...actions.map((item) => ({ ...item, type: "action" })),
    ],
    [pages, actions]
  );

  const sections = useMemo(() => {
    if (query.trim()) {
      const found = matchEntries(query, entries);
      return [
        { title: "Pages", items: found.filter((e) => e.type === "page") },
        { title: "Actions", items: found.filter((e) => e.type === "action") },
      ].filter((section) => section.items.length);
    }
    return [
      recent.length ? { title: "Recent", items: recent.map((item) => ({ ...item, type: "page" })) } : null,
      { title: "Actions", items: entries.filter((e) => e.type === "action") },
      { title: "Pages", items: entries.filter((e) => e.type === "page") },
    ].filter((section) => section && section.items.length);
  }, [query, entries, recent]);

  const flat = useMemo(() => sections.flatMap((section) => section.items), [sections]);

  useEffect(() => {
    document.getElementById(`dn-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => Math.min(current + 1, Math.max(flat.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (flat[active]) onPick(flat[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  let index = -1;
  return createPortal(
    <div className="dn-palette-wrap" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dn-palette" role="dialog" aria-modal="true" aria-label="Jump to a page or action">
        <div className="dn-palette__input">
          <Search size={20} aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Jump to a page or start something…"
            role="combobox"
            aria-expanded="true"
            aria-controls="dn-palette-list"
            aria-activedescendant={flat.length ? `dn-opt-${active}` : undefined}
            aria-label="Jump to"
          />
          <kbd>Esc</kbd>
        </div>

        <div className="dn-palette__list" id="dn-palette-list" role="listbox">
          {flat.length === 0 && <p className="dn-palette__empty">Nothing matches "{query}". Try another word.</p>}
          {sections.map((section) => (
            <div key={section.title}>
              <div className="dn-palette__group">{section.title}</div>
              {section.items.map((item) => {
                index += 1;
                const i = index;
                const Icon = item.icon;
                return (
                  <button
                    key={`${section.title}-${item.key}`}
                    id={`dn-opt-${i}`}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    className={`dn-palette__row ${i === active ? "is-active" : ""}`}
                    onMouseMove={() => setActive(i)}
                    onClick={() => onPick(item)}
                  >
                    <i><Icon size={18} /></i>
                    <span>{item.label}</span>
                    {item.badge > 0 && <b>{item.badge} new</b>}
                    {item.type === "action" && <small>Create</small>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="dn-palette__foot">
          <span><b>↑ ↓</b> to move</span>
          <span><b>Enter</b> to open</span>
          <span><b>Esc</b> to close</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default CommandPalette;
