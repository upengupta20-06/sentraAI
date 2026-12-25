import { useEffect, useState } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { motion } from "motion/react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import {
  ChartColumn,
  ChevronDown,
  Columns3,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  MessageSquareText,
  Moon,
  Plus,
  ScrollText,
  Search,
  Settings,
  Sun,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useLiveUpdates } from "../lib/live";
import { useSession, useSignOut } from "../lib/session";
import { toggleTheme, useTheme } from "../lib/theme";
import CommandMenu from "./CommandMenu";
import NewComplaint from "./NewComplaint";
import Notifications from "./Notifications";
import { Avatar, Button, ErrorPanel, Logo } from "./ui";

const WORK = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/queue", label: "Queue", icon: Inbox },
  { to: "/app/board", label: "Board", icon: Columns3 },
  { to: "/app/analytics", label: "Analytics", icon: ChartColumn },
  { to: "/app/replies", label: "Saved replies", icon: MessageSquareText },
];
const ADMIN = [
  { to: "/app/team", label: "Team", icon: Users },
  { to: "/app/settings", label: "Rules and settings", icon: Settings },
  { to: "/app/audit", label: "Audit log", icon: ScrollText },
];

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function NavList({ links, onNavigate }) {
  return (
    <ul>
      {links.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink to={to} end={end} className="nav-link" onClick={onNavigate}>
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    className="nav-active"
                    transition={{ type: "spring", stiffness: 480, damping: 38 }}
                  />
                )}
                <Icon size={18} aria-hidden />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function RequireStaff() {
  const { user, loading, error } = useSession();
  const location = useLocation();
  if (loading) return <div className="splash" role="status" aria-label="Loading" />;
  if (error && !user) {
    return (
      <div className="splash">
        <ErrorPanel error={error} onRetry={() => window.location.reload()} />
      </div>
    );
  }
  if (!user) {
    const next = location.pathname === "/app" ? "" : `?next=${encodeURIComponent(location.pathname + location.search)}`;
    return <Navigate to={`/login${next}`} replace />;
  }
  if (user.mustChangePassword) return <Navigate to="/new-password" replace />;
  return <Shell />;
}

function Shell() {
  const { user, canEdit, isAdmin } = useSession();
  const signOut = useSignOut();
  const theme = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const links = isAdmin ? [...WORK, ...ADMIN] : WORK;

  const connected = useLiveUpdates({
    onNotification: ({ type, title, body, complaint }) => {
      const show = type === "escalated" || type === "critical" ? toast.error : toast;
      show(title, {
        description: body,
        action: complaint ? { label: "Open", onClick: () => navigate(`/app/complaints/${complaint}`) } : undefined,
      });
    },
  });

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      {menuOpen && <div className="overlay side-overlay" onClick={() => setMenuOpen(false)} />}
      <aside className={`side ${menuOpen ? "side-open" : ""}`}>
        <div className="side-brand">
          <Logo />
          <span>SentraAI</span>
          <button type="button" className="side-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <X size={20} aria-hidden />
          </button>
        </div>
        <nav aria-label="Main">
          <NavList links={WORK} onNavigate={() => setMenuOpen(false)} />
          {isAdmin && (
            <>
              <p className="side-heading">Admin</p>
              <NavList links={ADMIN} onNavigate={() => setMenuOpen(false)} />
            </>
          )}
        </nav>
        <p className="side-status" role="status">
          <span className={`live-dot ${connected ? "on" : ""}`} aria-hidden />
          {connected ? "Live updates on" : "Reconnecting…"}
        </p>
      </aside>

      <div className="shell-main">
        <div className="topbar">
          <Button
            variant="quiet"
            icon={MenuIcon}
            className="menu-toggle"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          />
          <button type="button" className="search-button" onClick={() => setCommandOpen(true)}>
            <Search size={16} aria-hidden />
            <span>Search</span>
            <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <div className="topbar-actions">
            {canEdit && (
              <Button variant="primary" icon={Plus} onClick={() => setCreating(true)} aria-label="Log a complaint">
                <span className="wide-only">Log complaint</span>
              </Button>
            )}
            <Notifications />
            <Button
              variant="quiet"
              icon={theme === "dark" ? Sun : Moon}
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
            />
            <Menu.Root>
              <Menu.Trigger asChild>
                <button type="button" className="account" aria-label={`Account: ${user.name}`}>
                  <Avatar name={user.name} />
                  <ChevronDown size={14} aria-hidden />
                </button>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className="menu" align="end" sideOffset={8}>
                  <Menu.Label className="menu-label">
                    {user.name}
                    <br />
                    {user.email}
                  </Menu.Label>
                  <Menu.Item className="menu-item" onSelect={() => navigate("/app/profile")}>
                    <UserRound size={16} aria-hidden /> Your profile
                  </Menu.Item>
                  <Menu.Item className="menu-item" onSelect={signOut}>
                    <LogOut size={16} aria-hidden /> Sign out
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </div>
        <motion.main
          id="main"
          key={location.pathname}
          className="page"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 0.8, 0.3, 1] }}
        >
          <Outlet />
        </motion.main>
      </div>

      <CommandMenu
        open={commandOpen}
        onOpenChange={setCommandOpen}
        links={links}
        canEdit={canEdit}
        onNew={() => setCreating(true)}
        onSignOut={signOut}
      />
      <NewComplaint open={creating} onOpenChange={setCreating} />
    </div>
  );
}
