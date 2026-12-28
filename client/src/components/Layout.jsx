import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import NotificationBell from "./NotificationBell";
import ChangePasswordDialog from "./ChangePasswordDialog";
import { Avatar, BrandLogo } from "./UiPrimitives";
import {
  IconChevronLeft,
  IconChevronRight,
  IconKey,
  IconLogout,
  IconMenu,
  IconClose,
} from "./Icons";
import api from "../api";

const ROLE_LABELS = {
  SUPER_ADMIN: "Super Admin",
  HOD: "Head of Department",
  FACULTY: "Faculty Member",
  STUDENT: "Student",
};

export default function Layout({
  title,
  subtitle,
  navItems = [],
  activeNav,
  onNavChange,
  onNotificationClick,
  headerActions,
  children,
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [pwOpen, setPwOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    api.get("/api/auth/me").then((r) => setProfile(r.data)).catch(() => {});
  }, []);

  const displayUser = profile || user;
  const roleLabel = ROLE_LABELS[displayUser?.role] || displayUser?.role || "";

  function handleNav(key) {
    onNavChange?.(key);
    setMobileOpen(false);
  }

  function handleLogout() {
    logout();
    navigate("/login");
  }

  const sidebarContent = (isMobile = false) => {
    const isCompact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col bg-navy-900 text-slate-200 select-none">
        {/* Brand */}
        <div className={`flex h-16 shrink-0 items-center border-b border-white/10 px-4 ${isCompact ? "justify-center px-2" : "justify-between"}`}>
          <BrandLogo dark compact={isCompact} />
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <IconClose size={18} />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Primary navigation">
          {!isCompact && (
            <div className="mb-2.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400/80">
              {displayUser?.role === "SUPER_ADMIN"
                ? "University Admin"
                : displayUser?.role === "HOD"
                ? `${displayUser?.department || "Dept"} Administration`
                : displayUser?.role === "FACULTY"
                ? "Faculty Workspace"
                : "Student Portal"}
            </div>
          )}
          <ul className="space-y-1">
            {navItems.map((item) => {
              const active = activeNav === item.key;
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => handleNav(item.key)}
                    title={isCompact ? item.label : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                      isCompact ? "justify-center px-2" : ""
                    } ${
                      active
                        ? "bg-royal-600/25 text-white shadow-inner ring-1 ring-inset ring-royal-500/35"
                        : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {active && !isCompact && (
                      <span
                        className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-royal-500"
                        aria-hidden="true"
                      />
                    )}
                    <span className={`shrink-0 ${active ? "text-royal-200" : "text-slate-400 group-hover:text-slate-200"}`}>
                      {item.icon}
                    </span>
                    {!isCompact && (
                      <>
                        <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                        {item.badge > 0 && (
                          <span
                            className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                              item.badgeTone === "red"
                                ? "bg-rose-500/25 text-rose-200 ring-1 ring-inset ring-rose-400/30"
                                : "bg-amber-400/20 text-amber-200 ring-1 ring-inset ring-amber-300/30"
                            }`}
                          >
                            {item.badge > 99 ? "99+" : item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Bottom user profile & actions */}
        <div className="shrink-0 border-t border-white/10 p-3 space-y-2">
          <div className={`flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2.5 ${isCompact ? "justify-center p-2" : ""}`}>
            <Avatar name={displayUser?.name} role={displayUser?.role} size="sm" />
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{displayUser?.name}</p>
                <p className="truncate text-[11px] text-slate-400">
                  {roleLabel}
                  {displayUser?.department ? ` · ${displayUser.department}` : ""}
                </p>
              </div>
            )}
          </div>

          <div className={`flex gap-1.5 ${isCompact ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={() => setPwOpen(true)}
              title="Change password"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/12 hover:text-white"
            >
              <IconKey size={14} />
              {!isCompact && <span>Password</span>}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
            >
              <IconLogout size={14} />
              {!isCompact && <span>Logout</span>}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col transition-all duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen ${
          collapsed ? "w-[74px]" : "w-[252px]"
        }`}
      >
        <div className="relative flex h-full flex-col">
          {sidebarContent(false)}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="absolute -right-3 top-[52px] z-20 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:border-slate-300 hover:text-navy-900"
          >
            {collapsed ? <IconChevronRight size={13} /> : <IconChevronLeft size={13} />}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-[264px] max-w-[82vw] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
            >
              <IconMenu size={18} />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-base font-bold tracking-tight text-navy-900 sm:text-lg">
                  {title}
                </h1>
                {displayUser?.role === "SUPER_ADMIN" ? (
                  <span className="hidden rounded-full bg-navy-900 px-2.5 py-0.5 text-[10px] font-semibold text-white sm:inline-flex">
                    All Departments
                  </span>
                ) : displayUser?.department ? (
                  <span className="hidden rounded-full bg-royal-50 px-2.5 py-0.5 text-[10px] font-semibold text-royal-800 ring-1 ring-inset ring-royal-200 sm:inline-flex">
                    {displayUser.department} Dept
                  </span>
                ) : null}
              </div>
              {subtitle && (
                <p className="hidden truncate text-xs text-slate-500 sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {headerActions}
            <NotificationBell onItemClick={onNotificationClick} />
            <div className="hidden h-6 w-px bg-slate-200 sm:block" />
            <div className="hidden items-center gap-2.5 sm:flex">
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-slate-800">{displayUser?.name}</p>
                <p className="text-[11px] text-slate-500">
                  {displayUser?.department ? `${displayUser.department} · ` : ""}
                  {roleLabel}
                </p>
              </div>
              <Avatar name={displayUser?.name} role={displayUser?.role} size="sm" />
            </div>
          </div>
        </header>

        {/* Scrollable page body */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {pwOpen && <ChangePasswordDialog onClose={() => setPwOpen(false)} />}
    </div>
  );
}
