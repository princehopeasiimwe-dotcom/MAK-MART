import { useEffect, useMemo, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, LayoutGrid, LogOut, Plus, Store } from "lucide-react";
import { GROUPS as DEFAULT_GROUPS, readRecent, rememberRecent } from "./navConfig";
import CommandPalette from "./CommandPalette";
import Launcher from "./Launcher";
import "../../styles/dashnav.css";

function CreateMenu({ variant, actions, onPick }) {
  return (
    <div className={`dn-create-menu is-${variant}`} role="menu" aria-label="Create">
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button key={action.key} type="button" role="menuitem" onClick={() => onPick(action)}>
            <i><Icon size={18} /></i>
            {action.label}
          </button>
        );
      })}
    </div>
  );
}

// Desktop: a grouped menu on the left with a Create button.
// Phone: a floating dock at the bottom, a + for creating, and a Menu that
// slides up a launcher sheet. The jump bar (Ctrl K) works on both.
function DashboardNav({
  items,
  actions,
  brandName,
  roleLabel,
  groups = DEFAULT_GROUPS,
  BrandIcon = Store,
  planSlot,
  canChangePlan,
  aiOn,
  dockSecondKey,
  paletteOpen,
  setPaletteOpen,
  onOpenPlans,
  onShare,
  onSignOut,
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [createOpen, setCreateOpen] = useState(null); // null | "rail" | "dock"
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [recentKeys, setRecentKeys] = useState(readRecent);

  useEffect(() => {
    const match = items.find((item) => item.to === pathname);
    if (!match) return;
    const next = rememberRecent(match.key);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecentKeys((current) => (current.join() === next.join() ? current : next));
  }, [pathname, items]);

  const recent = useMemo(
    () =>
      recentKeys
        .map((key) => items.find((item) => item.key === key))
        .filter((item) => item && item.to !== pathname)
        .slice(0, 3),
    [recentKeys, items, pathname]
  );

  const closeAll = () => {
    setCreateOpen(null);
    setLauncherOpen(false);
    setPaletteOpen(false);
  };

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setLauncherOpen(false);
        setCreateOpen(null);
        setPaletteOpen((open) => !open);
      } else if (event.key === "Escape") {
        setCreateOpen(null);
        setLauncherOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPaletteOpen]);

  // Going to another page always tidies away open sheets
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCreateOpen(null);
    setLauncherOpen(false);
  }, [pathname]);

  const pick = (entry) => {
    closeAll();
    if (entry.run === "share") onShare();
    else if (entry.to) navigate(entry.to);
  };

  const askAi = () => {
    closeAll();
    window.dispatchEvent(new Event("mm-open-assistant"));
  };

  const find = (key) => items.find((item) => item.key === key);
  const slots = { home: find("home"), second: find(dockSecondKey), messages: find("messages") };
  const dockItem = (item) => {
    if (!item) return null;
    const Icon = item.icon;
    return (
      <NavLink
        to={item.to}
        aria-label={item.label}
        className={({ isActive }) => `dn-dock__item ${isActive && !launcherOpen ? "is-on" : ""}`}
      >
        <Icon size={22} />
        <span>{item.label}</span>
        {item.badge > 0 && <em aria-label={`${item.badge} unread`}>{item.badge}</em>}
      </NavLink>
    );
  };

  return (
    <>
      {/* ---------- desktop rail ---------- */}
      <aside className="dn-rail" aria-label="Dashboard menu">
        <div className="dn-rail__brand">
          <span className="dn-logo"><BrandIcon size={20} /></span>
          <div>
            <b>{brandName}</b>
            <small>{roleLabel}</small>
          </div>
        </div>

        {actions.length > 0 && (
          <div className="dn-create-wrap">
            <button
              type="button"
              className="dn-create"
              aria-haspopup="menu"
              aria-expanded={createOpen === "rail"}
              onClick={() => setCreateOpen((open) => (open === "rail" ? null : "rail"))}
            >
              <Plus size={18} strokeWidth={2.6} />
              Create
              <ChevronDown size={16} />
            </button>
            {createOpen === "rail" && (
              <>
                <div className="dn-clickaway" onClick={() => setCreateOpen(null)} />
                <CreateMenu variant="pop" actions={actions} onPick={pick} />
              </>
            )}
          </div>
        )}

        <nav className="dn-rail__nav">
          {groups.map((group) => {
            const list = items.filter((item) => item.group === group.id);
            if (!list.length) return null;
            return (
              <div key={group.id} className="dn-group">
                {group.title && <div className="dn-group__title">{group.title}</div>}
                {list.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink key={item.key} to={item.to} className={({ isActive }) => `dn-link ${isActive ? "is-active" : ""}`}>
                      <Icon size={19} />
                      <span>{item.label}</span>
                      {item.badge > 0 && <em aria-label={`${item.badge} unread`}>{item.badge}</em>}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="dn-rail__foot">
          {planSlot && (
            <div className="dn-plan">
              <span>Your plan</span>
              {planSlot}
            </div>
          )}
          <div className="dn-mini">
            <Link to="/"><Store size={15} />Marketplace</Link>
            <button type="button" onClick={onSignOut}><LogOut size={15} />Sign out</button>
          </div>
        </div>
      </aside>

      {/* ---------- phone dock ---------- */}
      <nav className="dn-dock" aria-label="Quick navigation">
        {dockItem(slots.home)}
        {dockItem(slots.second)}
        {actions.length > 0 ? (
          <button
            type="button"
            className="dn-dock__plus"
            aria-label="Create"
            aria-haspopup="menu"
            aria-expanded={createOpen === "dock"}
            onClick={() => {
              setLauncherOpen(false);
              setCreateOpen((open) => (open === "dock" ? null : "dock"));
            }}
          >
            <Plus size={26} strokeWidth={2.6} />
          </button>
        ) : (
          <span className="dn-dock__gap" />
        )}
        {dockItem(slots.messages)}
        <button
          type="button"
          className={`dn-dock__item ${launcherOpen ? "is-on" : ""}`}
          aria-label="Menu"
          aria-expanded={launcherOpen}
          onClick={() => {
            setCreateOpen(null);
            setLauncherOpen((open) => !open);
          }}
        >
          <LayoutGrid size={22} />
          <span>Menu</span>
        </button>
      </nav>

      {createOpen === "dock" && (
        <>
          <div className="dn-scrim" onClick={() => setCreateOpen(null)} />
          <CreateMenu variant="fan" actions={actions} onPick={pick} />
        </>
      )}

      {launcherOpen && (
        <Launcher
          groups={groups}
          pages={items}
          actions={actions}
          recent={recent}
          aiOn={aiOn}
          canChangePlan={canChangePlan}
          onPick={pick}
          onAskAi={askAi}
          onOpenPlans={() => {
            closeAll();
            onOpenPlans();
          }}
          onHome={() => {
            closeAll();
            navigate("/");
          }}
          onSignOut={() => {
            closeAll();
            onSignOut();
          }}
          onClose={() => setLauncherOpen(false)}
        />
      )}

      {paletteOpen && (
        <CommandPalette pages={items} actions={actions} recent={recent} onPick={pick} onClose={() => setPaletteOpen(false)} />
      )}
    </>
  );
}

export default DashboardNav;
