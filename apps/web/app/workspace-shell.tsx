"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HealthProvider, Status } from "./status";

type IconName =
  | "grid" | "layers" | "terminal" | "shield" | "plug" | "settings"
  | "search" | "sun" | "moon" | "menu" | "chevron" | "activity"
  | "arrow" | "clock" | "command" | "close";

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></>,
    terminal: <><path d="m4 17 6-6-6-6"/><path d="M12 19h8"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    plug: <><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M5 8h14v4a7 7 0 0 1-14 0V8Z"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    arrow: <><path d="M7 17 17 7"/><path d="M7 7h10v10"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    command: <><path d="M9 7V5a2 2 0 1 0-2 2h10a2 2 0 1 0-2-2v14a2 2 0 1 0 2-2H7a2 2 0 1 0 2 2V7Z"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

const navigation: { label: string; icon: IconName; group: string; description: string }[] = [
  { label: "Overview", icon: "grid", group: "Workspace", description: "Your workspace at a glance." },
  { label: "Applications", icon: "layers", group: "Workspace", description: "A home for your connected applications." },
  { label: "Developer tools", icon: "terminal", group: "Build", description: "A central place for developer utilities." },
  { label: "Security lab", icon: "shield", group: "Build", description: "Your security tooling and lab environment." },
  { label: "Integrations", icon: "plug", group: "Manage", description: "Services and connections used by your workspace." },
  { label: "Settings", icon: "settings", group: "Manage", description: "Workspace preferences and configuration." },
];

function ThemeControl({ theme, onToggle }: { theme: "dark" | "light"; onToggle: () => void }) {
  return <button className="icon-button" type="button" onClick={onToggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>;
}

export function WorkspaceShell() {
  return <HealthProvider><Shell /></HealthProvider>;
}

function Shell() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [active, setActive] = useState("Overview");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [themeLoaded, setThemeLoaded] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("workspace-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch { /* Storage can be blocked by browser settings. */ }
    setThemeLoaded(true);
  }, []);

  useEffect(() => {
    if (!themeLoaded) return;
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem("workspace-theme", theme); } catch { /* Preference stays in memory. */ }
  }, [theme, themeLoaded]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (searchOpen && !dialog.open) dialog.showModal();
    if (!searchOpen && dialog.open) dialog.close();
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredNavigation = useMemo(
    () => navigation.filter((item) => item.label.toLowerCase().includes(query.toLowerCase())),
    [query],
  );
  const current = navigation.find((item) => item.label === active) ?? navigation[0];

  const selectPage = (label: string) => {
    setActive(label);
    setMobileOpen(false);
    setSearchOpen(false);
    setQuery("");
  };

  const sidebar = (
    <aside className={`workspace-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}>
      <div className="brand-row">
        <div className="brand-mark">C<span>.</span></div>
        {!collapsed && <div className="brand-copy"><strong>Cheenu&apos;s Workspace</strong><span>PERSONAL CONSOLE</span></div>}
        <button className="sidebar-close icon-button" type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><Icon name="close" /></button>
      </div>

      <div className="sidebar-scroll">
        {(["Workspace", "Build", "Manage"] as const).map((group) => (
          <div className="nav-group" key={group}>
            {!collapsed && <p className="nav-heading">{group}</p>}
            {navigation.filter((item) => item.group === group).map((item) => (
              <button key={item.label} type="button" title={collapsed ? item.label : undefined} aria-current={active === item.label ? "page" : undefined} className={`nav-item ${active === item.label ? "active" : ""}`} onClick={() => selectPage(item.label)}>
                <Icon name={item.icon} /><span>{item.label}</span>
                {active === item.label && <i />}
              </button>
            ))}
          </div>
        ))}
      </div>

      <div className="sidebar-bottom">
        <div className="profile-chip"><div className="avatar">C</div>{!collapsed && <div className="profile-copy"><strong>Personal workspace</strong><span>Single-user environment</span></div>}</div>
        <button className="collapse-button" type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}><Icon name="chevron" />{!collapsed && <span>Collapse sidebar</span>}</button>
      </div>
    </aside>
  );

  return (
    <div className="workspace-frame">
      {sidebar}
      {mobileOpen && <button className="mobile-scrim" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <div className="workspace-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu icon-button" type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen}><Icon name="menu" /></button>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={14}/><strong>{active}</strong></div>
          </div>
          <div className="topbar-actions">
            <button ref={searchTrigger} className="search-trigger" type="button" aria-label="Search workspace" onClick={() => setSearchOpen(true)}><Icon name="search" /><span>Search workspace</span><kbd>⌘ K</kbd></button>
            <span className="topbar-divider" />
            <ThemeControl theme={theme} onToggle={() => setTheme((value) => value === "dark" ? "light" : "dark")} />
            <div className="topbar-avatar" title="Personal workspace">C</div>
          </div>
        </header>

        <main className="page-content">
          {active === "Overview" ? (
            <>
              <div className="page-heading">
                <div><p className="eyebrow">PERSONAL CONSOLE <span> / </span> OVERVIEW</p><h1>Good to see you.</h1><p className="page-subtitle">Your tools, projects and connected services in one place.</p></div>
                <div className="date-chip"><Icon name="clock" size={15}/><span>Workspace overview</span></div>
              </div>

              <section className="hero-panel">
                <div className="hero-copy"><div className="hero-kicker"><span className="hero-dot" /> YOUR ENVIRONMENT</div><h2>A focused space<br/>to get things done.</h2><p>A single control center for the software you build, the tools you use and the systems you manage.</p><button className="hero-button" type="button" onClick={() => selectPage("Applications")}>Explore workspace <Icon name="arrow" size={15}/></button></div>
                <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/><div className="core-node"><span>C.</span></div><div className="orbit-node node-a"><Icon name="terminal" size={17}/></div><div className="orbit-node node-b"><Icon name="shield" size={17}/></div><div className="orbit-node node-c"><Icon name="layers" size={17}/></div></div>
              </section>

              <div className="section-heading"><div><h2>System status</h2><p>Live connection checks for your workspace.</p></div></div>
              <section className="status-grid">
                <article className="status-card"><div className="status-card-top"><span className="status-icon"><Icon name="activity"/></span><span className="status-tag">API</span></div><h3>Backend service</h3><Status service="backend"/><a href="/api/health" target="_blank" rel="noreferrer">View health endpoint <Icon name="arrow" size={13}/></a></article>
                <article className="status-card"><div className="status-card-top"><span className="status-icon"><Icon name="layers"/></span><span className="status-tag">DATABASE</span></div><h3>Data layer</h3><Status service="database"/></article>
                <article className="status-card"><div className="status-card-top"><span className="status-icon"><Icon name="plug"/></span><span className="status-tag">FRONTEND</span></div><h3>Web application</h3><p className="status-description">This page loaded successfully.</p></article>
              </section>

              <div className="section-heading quick-heading"><div><h2>Workspace areas</h2><p>Navigation is ready. Feature modules will arrive in later phases.</p></div></div>
              <section className="area-grid">
                {navigation.slice(1).map((item) => <button type="button" key={item.label} className="area-card" onClick={() => selectPage(item.label)}><span className="area-icon"><Icon name={item.icon}/></span><span className="area-copy"><strong>{item.label}</strong><small>{item.description}</small></span><span className="area-arrow"><Icon name="arrow" size={15}/></span></button>)}
              </section>
            </>
          ) : active === "Settings" ? (
            <section className="placeholder-page">
              <h1>Settings</h1>
              <p>Appearance preferences are stored in this browser.</p>
              <div className="phase-note"><strong>Appearance</strong><div className="theme-options">
                <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme("light")}>Light</button>
                <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>Dark</button>
              </div></div>
            </section>
          ) : (
            <section className="placeholder-page">
              <div className="placeholder-icon"><Icon name={current.icon} size={25}/></div>
              <p className="eyebrow">WORKSPACE AREA</p><h1>{active}</h1><p>{current.description}</p>
              <div className="phase-note"><span>IN THE ROADMAP</span><strong>This area is scaffolded for a later phase.</strong><small>Phase 2 establishes navigation and layout. Functional modules will be added in their planned implementation phases.</small></div>
              <button type="button" className="back-link" onClick={() => selectPage("Overview")}>← Back to overview</button>
            </section>
          )}
          <footer className="workspace-footer"><span>CHEENU&apos;S WORKSPACE</span><span>FOUNDATION · PHASE 2</span></footer>
        </main>
      </div>

      <dialog ref={dialogRef} className="command-dialog" aria-label="Search workspace"
        onClose={() => { setSearchOpen(false); setQuery(""); searchTrigger.current?.focus(); }}
        onClick={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}>
        <div className="command-input"><Icon name="search"/><input autoFocus aria-label="Search workspace areas" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Jump to a workspace area..." onKeyDown={(event) => {
          if (event.key === "Enter" && filteredNavigation[0]) selectPage(filteredNavigation[0].label);
        }}/><button type="button" className="icon-button" aria-label="Close search" onClick={() => setSearchOpen(false)}><Icon name="close"/></button></div>
        <p className="command-label">NAVIGATION</p><div className="command-results">{filteredNavigation.length ? filteredNavigation.map((item) => <button type="button" key={item.label} onClick={() => selectPage(item.label)}><Icon name={item.icon}/><span>{item.label}</span><Icon name="arrow" size={14}/></button>) : <p className="no-results" role="status">No matching areas.</p>}</div>
        <div className="command-footer"><span><Icon name="command" size={13}/> Quick navigation</span><span>ESC to close</span></div>
      </dialog>
    </div>
  );
}
