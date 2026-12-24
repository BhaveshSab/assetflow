import { motion } from "framer-motion";
import { ScanLine } from "lucide-react";

import Sidebar, { type SidebarProps } from "@/components/dashboard/Sidebar";
import TopHeader from "@/components/dashboard/TopHeader";

export type ViewName =
  | "Dashboard"
  | "AssetDirectory"
  | "AllocationsTransfers"
  | "ResourceBooking"
  | "Maintenance"
  | "AssetAudits"
  | "ReportsAnalytics"
  | "OrganizationSetup"
  | "ActivityLogs"
  | "MyAssets";

export interface DashboardLayoutProps {
  children: React.ReactNode;
  className?: string;
  /** Currently active view (drives content transition key). */
  currentView?: ViewName;
  /** Props forwarded to the RBAC Sidebar. */
  sidebarProps: SidebarProps;
}

/**
 * Dark-mode dashboard shell: RBAC Sidebar + TopHeader + scrollable content.
 *
 * The Sidebar manages its own mobile drawer, collapse, and sign-out confirm.
 */
export default function DashboardLayout({
  children,
  className,
  currentView = "Dashboard",
  sidebarProps,
}: DashboardLayoutProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {/*
        The skip link: the first thing in the tab order. Without it a keyboard
        user has to tab through the whole navigation on every page load
        (WCAG 2.4.1 Bypass Blocks).
      */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[400] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Skip to the main content
      </a>

      {/* ── RBAC Sidebar (self-managed mobile/collapse) ────── */}
      <Sidebar {...sidebarProps} />

      {/* ── Main area ─────────────────────────────────────── */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <TopHeader
          userName={sidebarProps.user.name}
          avatarUrl={sidebarProps.user.avatar}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 overflow-y-auto p-4 sm:p-6 ${className ?? ""}`}
        >
          <a
            href={`${import.meta.env.BASE_URL}scan`}
            className="mb-4 inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-soft shadow-sm transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <ScanLine size={16} aria-hidden="true" />
            Scan / look up an asset
          </a>
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{
              type: "spring" as const,
              stiffness: 350,
              damping: 30,
            }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
