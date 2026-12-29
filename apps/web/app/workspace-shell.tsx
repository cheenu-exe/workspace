"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { HealthProvider, Status } from "./status";
import { ToolWorkspace } from "./tool-workspace";
import { ReportsWorkspace } from "./reports-workspace";
import { themes, parseTheme, type WorkspaceTheme } from "../lib/workspace-theme";

type IconName =
  | "grid" | "layers" | "terminal" | "shield" | "plug" | "settings"
  | "search" | "sun" | "moon" | "menu" | "chevron" | "activity"
  | "arrow" | "clock" | "command" | "close" | "file";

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
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    command: <><path d="M9 7V5a2 2 0 1 0-2 2h10a2 2 0 1 0-2-2v14a2 2 0 1 0 2-2H7a2 2 0 1 0 2 2V7Z"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

const navigation: { label: string; icon: IconName; group: string }[] = [
  { label: "Overview", icon: "grid", group: "Workspace" },
  { label: "All Tools", icon: "layers", group: "Workspace" },
  { label: "Web Security", icon: "shield", group: "Tools" },
  { label: "Network Tools", icon: "plug", group: "Tools" },
  { label: "Steganography", icon: "layers", group: "Tools" },
  { label: "Custom Tools", icon: "terminal", group: "Tools" },
  { label: "History", icon: "clock", group: "Manage" },
  { label: "Saved Results", icon: "activity", group: "Manage" },
  { label: "Reports", icon: "file", group: "Manage" },
  { label: "Settings", icon: "settings", group: "Manage" },
];

function ThemeControl({ theme, onChange }: { theme: WorkspaceTheme; onChange: (theme: WorkspaceTheme) => void }) {
  return <select className="theme-select" aria-label="Workspace theme" value={theme} onChange={event => onChange(parseTheme(event.target.value))}>
    {themes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select>;
}

export function WorkspaceShell() {
  return <HealthProvider><Shell /></HealthProvider>;
}

function Shell() {
  const [theme, setTheme] = useState<WorkspaceTheme>("ember");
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
      setTheme(parseTheme(saved));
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

  const selectPage = (label: string) => {
    setActive(label);
    setMobileOpen(false);
    setSearchOpen(false);
    setQuery("");
  };

  const sidebar = (
    <aside className={`workspace-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}>
      <div className="brand-row">
        <div className="brand-mark workspace-logo" title="Cheenu’s Workspace"><Image src="/workspace-logo.webp" alt="Cheenu’s Workspace logo" width={34} height={34} unoptimized priority /></div>
        {!collapsed && <div className="brand-copy"><strong>Cheenu&apos;s Workspace</strong><span>PERSONAL TOOLKIT</span></div>}
        <button className="sidebar-close icon-button" type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><Icon name="close" /></button>
      </div>

      <div className="sidebar-scroll">
        {(["Workspace", "Tools", "Manage"] as const).map((group) => (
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
        <div className="profile-chip"><div className="avatar workspace-logo"><Image src="/workspace-logo.webp" alt="" width={30} height={30} unoptimized /></div>{!collapsed && <div className="profile-copy"><strong>Personal workspace</strong><span>Browser-local data</span></div>}</div>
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
            <button ref={searchTrigger} className="search-trigger" type="button" aria-label="Search workspace" onClick={() => setSearchOpen(true)}><Icon name="search" /><span>Search workspace</span><kbd>Ctrl K</kbd></button>
            <span className="topbar-divider" />
            <ThemeControl theme={theme} onChange={setTheme} />
            <div className="topbar-avatar workspace-logo" title="Personal workspace"><Image src="/workspace-logo.webp" alt="Personal workspace" width={29} height={29} unoptimized /></div>
          </div>
        </header>

        <main className="page-content">
          <div hidden={active === "Settings" || active === "Reports"}><ToolWorkspace page={active} navigate={selectPage} /></div>
          <div hidden={active !== "Reports"}><ReportsWorkspace /></div>
          {active === "Settings" && (
            <section className="tool-workspace">
              <div className="tool-heading"><div><h1>Settings</h1><p>Appearance and service connectivity</p></div></div>
              <div className="tool-panel"><header>Appearance</header><div className="theme-options">
                {themes.map(item => <button key={item.id} type="button" aria-pressed={theme === item.id} onClick={() => setTheme(item.id)}><span className={`theme-swatch swatch-${item.id}`} aria-hidden="true" />{item.name}</button>)}
              </div></div>
              <h2>System status</h2><section className="status-grid">
                <article className="status-card"><h3>Backend service</h3><Status service="backend"/></article>
                <article className="status-card"><h3>Data layer</h3><Status service="database"/></article>
              </section>
            </section>
          )}
          </main>
        <footer className="workspace-footer"><span>Browser-local workspace</span><span>{themes.find(item => item.id === theme)?.name}</span></footer>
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
