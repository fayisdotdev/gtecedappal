import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity, BookOpen, Building2, ClipboardCheck, LayoutDashboard,
  LogOut, Menu, Users, X,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext.jsx";
import { NAV_ITEMS, ROLE_LABELS } from "../lib/domain.js";
import { useToast } from "./Toast.jsx";

const ICONS = {
  "/dashboard": LayoutDashboard,
  "/people": Users,
  "/academics": BookOpen,
  "/attendance": ClipboardCheck,
  "/reports": Activity,
};

export default function AppShell() {
  const { profile, signOut } = useAuth();
  const { notify } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const navItems = NAV_ITEMS.filter((item) => item.roles.includes(profile.role));

  async function handleSignOut() {
    try {
      await signOut();
      navigate("/login");
    } catch (error) {
      notify(error.message || "Could not sign out.", "error");
    }
  }

  return (
    <div className="workspace">
      <aside className="desktop-sidebar">
        <a className="brand" href="#/dashboard">
          <span className="brand-mark"><Building2 size={21} /></span>
          <span>GTEC <small>Attendance control</small></span>
        </a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ to, label }) => {
            const Icon = ICONS[to];
            return (
              <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`}>
                <Icon size={19} />
                <span>{label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="signed-in-card">
            <span className="avatar">{profile.full_name?.slice(0, 1)?.toUpperCase() || "U"}</span>
            <div className="profile-caption">
              <strong>{profile.full_name}</strong>
              <span>{ROLE_LABELS[profile.role]}</span>
            </div>
            <button type="button" className="icon-button subtle" onClick={handleSignOut} aria-label="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="mobile-header">
        <a className="brand" href="#/dashboard">
          <span className="brand-mark"><Building2 size={19} /></span>
          <span>GTEC <small>Attendance control</small></span>
        </a>
        <button className="icon-button" type="button" aria-label="Open navigation" onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>
      {menuOpen && (
        <div className="mobile-menu">
          {navItems.map(({ to, label }) => {
            const Icon = ICONS[to];
            return <NavLink key={to} to={to} onClick={() => setMenuOpen(false)}><Icon size={18} />{label}</NavLink>;
          })}
          <button type="button" onClick={handleSignOut}><LogOut size={18} />Sign out</button>
        </div>
      )}

      <main className="main-content">
        <div className="mobile-profile">
          <span className="avatar">{profile.full_name?.slice(0, 1)?.toUpperCase() || "U"}</span>
          <div><strong>{profile.full_name}</strong><span>{ROLE_LABELS[profile.role]}</span></div>
        </div>
        <Outlet />
      </main>
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        {navItems.slice(0, 4).map(({ to, label }) => {
          const Icon = ICONS[to];
          return (
            <NavLink key={to} to={to} className={({ isActive }) => isActive ? "mobile-nav-active" : ""}>
              <Icon size={19} /><span>{label === "Overview" ? "Home" : label.split(" ")[0]}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
