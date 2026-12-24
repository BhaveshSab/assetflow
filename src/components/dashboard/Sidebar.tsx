import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Package,
  Boxes,
  Wrench,
  CalendarCheck,
  ShieldCheck,
  Activity,
  BarChart3,
  ArrowLeftRight,
  User,
  Crown,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Bell,
  Building2,
} from "lucide-react";

import { ConfirmDialog } from "@/components/ui/dialog";
import { formatPersonName } from "@/lib/displayFormat";

// ─────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────
export type Role = "ADMIN" | "ASSET_MANAGER" | "DEPARTMENT_HEAD" | "EMPLOYEE";

interface NavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: number | null;
  section?: string;
}

export interface SidebarUser {
  name: string;
  email: string;
  role: Role;
  avatar?: string;
}

export interface SidebarProps {
  user: SidebarUser;
  onSignOut: () => void;
  activePage: string;
  onNavigate: (pageId: string) => void;
  badges?: {
    pendingTransfers?: number;
    maintenanceRequests?: number;
    overdueReturns?: number;
    notifications?: number;
  };
}

// ─────────────────────────────────────────────────────────────
// SIDEBAR NAV CONFIG — RBAC
// ─────────────────────────────────────────────────────────────
const ALL_NAV_ITEMS: (NavItem & { allowedRoles: Role[] })[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, section: "MAIN", allowedRoles: ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD", "EMPLOYEE"] },
  { id: "asset-directory", label: "Asset Directory", icon: Boxes, section: "MAIN", allowedRoles: ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD"] },

  { id: "allocations", label: "Allocations & Transfers", icon: ArrowLeftRight, section: "OPERATIONS", allowedRoles: ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD", "EMPLOYEE"] },
  { id: "booking", label: "Resource Booking", icon: CalendarCheck, section: "OPERATIONS", allowedRoles: ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD", "EMPLOYEE"] },
  { id: "maintenance", label: "Maintenance", icon: Wrench, section: "OPERATIONS", allowedRoles: ["ADMIN", "ASSET_MANAGER", "DEPARTMENT_HEAD", "EMPLOYEE"] },

  { id: "my-assets", label: "My Assets", icon: Package, section: "MY WORKSPACE", allowedRoles: ["EMPLOYEE"] },

  { id: "audits", label: "Asset Audits", icon: ShieldCheck, section: "COMPLIANCE & DATA", allowedRoles: ["ADMIN", "ASSET_MANAGER"] },
  { id: "reports", label: "Reports & Analytics", icon: BarChart3, section: "COMPLIANCE & DATA", allowedRoles: ["ADMIN", "ASSET_MANAGER"] },

  { id: "organization", label: "Organization Setup", icon: Building2, section: "SYSTEM", allowedRoles: ["ADMIN"] },
  { id: "activity", label: "Activity Logs", icon: Activity, section: "SYSTEM", allowedRoles: ["ADMIN", "ASSET_MANAGER"] },
];

// ─────────────────────────────────────────────────────────────
// ROLE CONFIG
// ─────────────────────────────────────────────────────────────
const roleConfig: Record<Role, { label: string; color: string; icon: React.ElementType }> = {
  ADMIN:           { label: "Admin",         color: "bg-violet/20 text-violet border border-violet/30", icon: Crown },
  ASSET_MANAGER:   { label: "Asset Manager", color: "bg-info/20 text-info border border-info/30",       icon: ShieldCheck },
  DEPARTMENT_HEAD: { label: "Dept. Head",    color: "bg-warning/20 text-warning border border-warning/30",   icon: Briefcase },
  EMPLOYEE:        { label: "Employee",      color: "bg-success/20 text-success border border-success/30", icon: User },
};

const avatarColors = ["bg-info", "bg-violet", "bg-success", "bg-warning", "bg-danger", "bg-cyan-600"];
const getAvatarColor = (name: string) => avatarColors[name.charCodeAt(0) % avatarColors.length];

// ─────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────────
const Sidebar = ({ user, onSignOut, activePage, onNavigate, badges = {} }: SidebarProps) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showSignout, setShowSignout] = useState(false);

  // The drawer on a small screen covers the page: Escape closes it and the
  // page behind it must not scroll (WCAG 2.1.2 — no keyboard trap).
  useEffect(() => {
    if (!mobileOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  const allowedItems = ALL_NAV_ITEMS.filter((item) => item.allowedRoles.includes(user.role));

  const sections = allowedItems.reduce<Record<string, NavItem[]>>((acc, item) => {
    const sec = item.section ?? "MAIN";
    if (!acc[sec]) acc[sec] = [];
    acc[sec].push(item);
    return acc;
  }, {});

  const getBadge = (id: string): number | null => {
    if (id === "allocations") return badges.pendingTransfers ?? null;
    if (id === "maintenance") return badges.maintenanceRequests ?? null;
    if (id === "asset-directory") return badges.overdueReturns ?? null;
    return null;
  };

  const initials = user.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
  const roleCfg = roleConfig[user.role];
  const RoleIcon = roleCfg.icon;

  const handleNav = (id: string) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <>
      {/* ── MOBILE OVERLAY ── */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* ── MOBILE HAMBURGER ── */}
      <button
        type="button"
        aria-label="Open the navigation menu"
        aria-expanded={mobileOpen}
        aria-controls="app-sidebar"
        onClick={() => setMobileOpen(true)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-surface border border-line rounded-xl text-ink-muted hover:text-ink transition-colors"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      {/* ── SIDEBAR ── */}
      <motion.aside
        id="app-sidebar"
        aria-label="Navigation"
        animate={{ width: collapsed ? 68 : 244 }}
        transition={{ type: "spring" as const, stiffness: 300, damping: 30 }}
        className={`
          fixed top-0 left-0 h-screen z-50
          bg-canvas border-r border-line/60
          flex flex-col
          shadow-[4px_0_24px_rgba(0,0,0,0.4)]
          transition-transform duration-300
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
          lg:translate-x-0 lg:relative lg:flex
        `}
      >
        {/* ── LOGO ── */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-line/60 flex-shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-info flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-600/30">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
                <rect x="2" y="3" width="7" height="7" rx="1.5" />
                <rect x="15" y="3" width="7" height="7" rx="1.5" />
                <rect x="2" y="14" width="7" height="7" rx="1.5" />
                <path d="M15 17.5h7M18.5 14v7" />
              </svg>
            </div>
            <AnimatePresence>
              {!collapsed && (
                <motion.span
                  initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }}
                  className="text-base font-extrabold text-ink tracking-tight whitespace-nowrap overflow-hidden"
                >
                  AssetFlow
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand the navigation" : "Collapse the navigation"}
            aria-expanded={!collapsed}
            className="hidden lg:flex p-1.5 rounded-lg text-ink-faint hover:text-ink-soft hover:bg-surface-3 transition-all flex-shrink-0"
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>

        {/* ── NAV SECTIONS ── */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2 space-y-5">
          {Object.entries(sections).map(([section, items]) => (
            <div key={section}>
              <AnimatePresence>
                {!collapsed && (
                  <motion.p
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="text-[10px] font-bold text-ink-faint uppercase tracking-widest px-2 mb-1.5"
                  >
                    {section}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  const badge = getBadge(item.id);

                  return (
                    <motion.button
                      key={item.id}
                      whileHover={{ x: collapsed ? 0 : 2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => handleNav(item.id)}
                      title={collapsed ? item.label : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                      className={`
                        w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl transition-all duration-150 text-left relative group
                        ${isActive
                          ? "bg-info/20 text-info border border-info/25 shadow-sm"
                          : "text-ink-subtle hover:text-ink hover:bg-surface-3/60 border border-transparent"}
                        ${collapsed ? "justify-center" : ""}
                      `}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeBar"
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-info rounded-full"
                        />
                      )}

                      <Icon size={17} className={`flex-shrink-0 ${isActive ? "text-info" : ""}`} />

                      <AnimatePresence>
                        {!collapsed && (
                          <motion.span
                            initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }}
                            className="text-[13px] font-medium flex-1 min-w-0 whitespace-nowrap overflow-hidden text-ellipsis"
                          >
                            {item.label}
                          </motion.span>
                        )}
                      </AnimatePresence>

                      {badge !== null && badge > 0 && !collapsed && (
                        <span className="flex-shrink-0 text-[10px] font-bold bg-warning/20 text-warning border border-warning/30 px-1.5 py-0.5 rounded-full min-w-[20px] text-center">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      )}

                      {badge !== null && badge > 0 && collapsed && (
                        <span className="absolute top-1 right-1 w-2 h-2 bg-warning rounded-full" />
                      )}

                      {collapsed && (
                        <div className="absolute left-full ml-3 px-2.5 py-1.5 bg-surface-3 border border-line text-ink text-xs rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap shadow-xl z-50">
                          {item.label}
                          {badge !== null && badge > 0 && (
                            <span className="ml-1.5 text-warning">({badge})</span>
                          )}
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* ── USER PROFILE SECTION ── */}
        <div className="border-t border-line/60 p-3 flex-shrink-0">
          <AnimatePresence>
            {!collapsed ? (
              <motion.div
                key="expanded" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-2"
              >
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-surface-3/40 border border-line">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-ink flex-shrink-0 ${getAvatarColor(user.name)}`}>
                    {initials}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">{formatPersonName(user.name)}</p>
                    <p className="text-[10px] text-ink-subtle truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate("activity")}
                    aria-label={
                      (badges.notifications ?? 0) > 0
                        ? `Open the activity log (${badges.notifications} unread notifications)`
                        : "Open the activity log"
                    }
                    title="Notifications are recorded in the activity log"
                    className="relative p-1 rounded-lg hover:bg-surface-3 transition-colors flex-shrink-0"
                  >
                    <Bell size={13} className="text-ink-muted" />
                    {(badges.notifications ?? 0) > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-danger rounded-full text-[8px] text-white font-bold flex items-center justify-center">
                        {badges.notifications}
                      </span>
                    )}
                  </button>
                </div>

                <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold ${roleCfg.color}`}>
                  <RoleIcon size={11} />
                  {roleCfg.label}
                  {user.role === "ADMIN" && (
                    <span className="ml-auto text-[9px] bg-violet/20 px-1 rounded">ADMIN</span>
                  )}
                </div>

                <button
                  onClick={() => setShowSignout(true)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-ink-subtle hover:text-danger hover:bg-danger/10 transition-all text-[12px] font-medium"
                >
                  <LogOut size={13} />
                  Sign Out
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="collapsed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-2"
              >
                <div
                  title={`${user.name} — ${roleCfg.label}`}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-ink ${getAvatarColor(user.name)}`}
                >
                  {initials}
                </div>
                <button
                  onClick={() => setShowSignout(true)}
                  title="Sign Out"
                  className="p-1.5 rounded-lg text-ink-faint hover:text-danger hover:bg-danger/10 transition-all"
                >
                  <LogOut size={14} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.aside>

      {/* ── SIGN OUT CONFIRM ── */}
      <ConfirmDialog
        open={showSignout}
        title="Sign out of AssetFlow?"
        message="You'll need to log back in to access your workspace."
        confirmLabel="Sign Out"
        destructive
        onCancel={() => setShowSignout(false)}
        onConfirm={() => {
          setShowSignout(false);
          onSignOut();
        }}
      />
    </>
  );
};

export default Sidebar;
