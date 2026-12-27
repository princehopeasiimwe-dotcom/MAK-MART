import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Crown, LogOut, Search, Sparkles, Store } from "lucide-react";
import { GROUPS as DEFAULT_GROUPS, matchEntries } from "./navConfig";
import "../../styles/dashnav.css";

// Phone menu: a sheet that slides up from the bottom, under the thumb.
// Search at the top, recent pages, then every page grouped in tiles.
function Launcher({ groups = DEFAULT_GROUPS, pages, actions, recent, aiOn, canChangePlan, onPick, onAskAi, onOpenPlans, onHome, onSignOut, onClose }) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const found = useMemo(() => {
    if (!query.trim()) return null;
    const entries = [
      ...pages.map((item) => ({ ...item, type: "page" })),
      ...actions.map((item) => ({ ...item, type: "action" })),
    ];
    return matchEntries(query, entries);
  }, [query, pages, actions]);

  const tile = (item) => {
    const Icon = item.icon;
    return (
      <button key={item.key} type="button" className="dn-tile" onClick={() => onPick(item)}>
        <span className="dn-tile__icon">
          <Icon size={22} />
          {item.badge > 0 && <em>{item.badge}</em>}
        </span>
        <b>{item.label}</b>
      </button>
    );
  };

  return createPortal(
    <div className="dn-launcher-wrap" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dn-launcher" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="dn-launcher__handle" aria-hidden="true" />

        <label className="dn-launcher__search">
          <Search size={18} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to… orders, insights, profile"
            aria-label="Search the menu"
          />
        </label>

        {found ? (
          <div className="dn-launcher__results">
            {found.length === 0 && <p className="dn-palette__empty">Nothing matches "{query}".</p>}
            {found.map((item) => {
              const Icon = item.icon;
              return (
                <button key={`${item.type}-${item.key}`} type="button" className="dn-launcher__row" onClick={() => onPick(item)}>
                  <i><Icon size={18} /></i>
                  <span>{item.label}</span>
                  {item.type === "action" && <small>Create</small>}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="dn-launcher__body">
            {recent.length > 0 && (
              <>
                <div className="dn-launcher__label">Recent</div>
                <div className="dn-launcher__recent">
                  {recent.map((item) => (
                    <button key={item.key} type="button" onClick={() => onPick(item)}>{item.label}</button>
                  ))}
                </div>
              </>
            )}

            {groups.map((group) => {
              const list = pages.filter((item) => item.group === group.id && item.key !== "home");
              const extras = group.id === "account";
              if (!list.length && !extras) return null;
              return (
                <div key={group.id}>
                  <div className="dn-launcher__label">{group.title || "Main"}</div>
                  <div className="dn-launcher__tiles">
                    {list.map(tile)}
                    {extras && canChangePlan && (
                      <button type="button" className="dn-tile" onClick={onOpenPlans}>
                        <span className="dn-tile__icon is-gold"><Crown size={22} /></span>
                        <b>My plan</b>
                      </button>
                    )}
                    {extras && aiOn && (
                      <button type="button" className="dn-tile" onClick={onAskAi}>
                        <span className="dn-tile__icon is-pink"><Sparkles size={22} /></span>
                        <b>Ask AI</b>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="dn-launcher__foot">
              <button type="button" onClick={onHome}><Store size={16} />View marketplace</button>
              <button type="button" className="is-out" onClick={onSignOut}><LogOut size={16} />Sign out</button>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body
  );
}

export default Launcher;
