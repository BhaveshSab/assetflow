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
  /** Currently active view (drives content key and default header title). */
  currentView?: ViewName;
  /** Optional overrides for the header title/subtitle on standalone pages. */
  pageTitle?: string;
  pageSubtitle?: string;
  /** Props forwarded to the RBAC Sidebar. */
  sidebarProps: SidebarProps;
}

const VIEW_META: Record<ViewName, { title: string; subtitle: string }> = {
  Dashboard: { title: "Overview", subtitle: "Workspace summary and key metrics" },
  AssetDirectory: { title: "Asset Directory", subtitle: "Inventory, tags and asset records" },
  AllocationsTransfers: { title: "Allocations & Transfers", subtitle: "Active custody and transfer requests" },
  ResourceBooking: { title: "Resource Booking", subtitle: "Reserve shared rooms and equipment" },
  Maintenance: { title: "Maintenance", subtitle: "Repair requests and technician assignments" },
  AssetAudits: { title: "Asset Audits", subtitle: "Audit cycles and discrepancy review" },
  ReportsAnalytics: { title: "Reports & Analytics", subtitle: "Utilization, heatmaps and department allocations" },
  OrganizationSetup: { title: "Organization Setup", subtitle: "Departments, categories and employees" },
  ActivityLogs: { title: "Activity Logs", subtitle: "Audit trail of recorded actions" },
  MyAssets: { title: "My Assets", subtitle: "Assets currently assigned to you" },
};

/**
 * Dashboard shell: RBAC Sidebar + TopHeader + scrollable content.
 */
export default function DashboardLayout({
  children,
  className,
  currentView = "Dashboard",
  pageTitle,
  pageSubtitle,
  sidebarProps,
}: DashboardLayoutProps) {
  const meta = VIEW_META[currentView] ?? VIEW_META.Dashboard;
  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[400] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Skip to the main content
      </a>

      <Sidebar {...sidebarProps} />

      <div className="flex flex-1 flex-col overflow-hidden">
        <TopHeader
          userName={sidebarProps.user.name}
          avatarUrl={sidebarProps.user.avatar}
          title={pageTitle ?? meta.title}
          subtitle={pageSubtitle ?? meta.subtitle}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 overflow-y-auto p-4 sm:p-6 ${className ?? ""}`}
        >
          <div key={`${currentView}-${pageTitle ?? ""}`}>{children}</div>
        </main>
      </div>
    </div>
  );
}
