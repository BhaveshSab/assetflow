import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Package, ArrowLeftRight, CalendarCheck, Wrench, Clock, AlertTriangle,
  CheckCircle2, Boxes, Activity, Bell, RefreshCw, ChevronRight,
  X, Zap, Plus, ClipboardCheck, ShieldCheck, Hourglass, FileWarning,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, LabelList,
  PieChart, Pie, Cell,
} from "recharts";
import { formatAuditSummary, formatPersonName } from "@/lib/displayFormat";
import { getSession, type AuthResponse } from "@/lib/auth";
import { apiGet, apiSend, unwrapList, withFreshReads } from "@/lib/api";
import RegisterAssetModal from "@/components/dashboard/RegisterAssetModal";
import { usePolling } from "@/hooks/usePolling";
import { type LucideIcon } from "lucide-react";
import { type ChartTooltipProps } from "@/types/chart";

// =============================================
// TYPES
// =============================================
interface ManagerKPI {
  assetsAvailable: number;
  assetsAllocated: number;
  maintenanceToday: number;
  activeBookings: number;
  pendingTransfers: number;
  upcomingReturns: number;
  overdueReturns: number;
  kpiTrends: Record<string, string>;
}

interface ChartPoint { date: string; allocated: number; available: number; }
interface PieSlice { name: string; value: number; color: string; }
interface PendingTransfer { id: number; _id?: string; assetTag: string; assetName: string; from: string; to: string; dept: string; requested: string; }
interface MaintenanceReq { id: number; _id?: string; assetTag: string; assetName: string; issue: string; priority: string; requestedBy: string; status: string; }
interface OverdueAsset { id: number; assetTag: string; assetName: string; employee: string; daysOverdue: number; dept: string; }
interface ActivityItem { id: number; text: string; actor?: string; time: string; status: "success" | "danger" | "warning" | "info"; }
interface Toast { msg: string; type: string; }

interface ManagerDashboardProps {
  onNavigate: (screen: string) => void;
  onSignOut: () => void;
}

// =============================================
// API SERVICE (real backend — no fake data; failures surface as errors)
// =============================================
const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

const statusForAction = (action: string): ActivityItem["status"] => {
  if (action.includes("overdue") || action.includes("reject")) return "danger";
  if (action.includes("maintenance") || action.includes("transfer")) return "warning";
  if (action.includes("booking")) return "info";
  return "success";
};

const MT_STATUS_DISPLAY: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  TECHNICIAN_ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  REJECTED: "Rejected",
};

const apiService = {
  getKPIs: async (): Promise<ManagerKPI> => {
    const d = await apiGet<Record<string, number>>("/reports/dashboard");
    return {
      assetsAvailable: d.assetsAvailable ?? 0,
      assetsAllocated: d.assetsAllocated ?? 0,
      maintenanceToday: d.assetsUnderMaintenance ?? d.maintenanceToday ?? 0,
      activeBookings: d.activeBookings ?? 0,
      pendingTransfers: d.pendingTransfers ?? 0,
      upcomingReturns: d.upcomingReturns ?? 0,
      overdueReturns: d.overdueReturns ?? 0,
      kpiTrends: {
        assetsAvailable: `${d.assetsAvailable ?? 0} ready to assign`,
        assetsAllocated: `${d.assetsAllocated ?? 0} in use`,
        maintenanceToday: `${d.maintenanceToday ?? 0} raised today`,
        activeBookings: `${d.activeBookings ?? 0} right now`,
        pendingTransfers: "Awaiting your approval",
        upcomingReturns: "Next 7 days",
        overdueReturns: "Needs immediate action",
      },
    };
  },
  getChartData: async (): Promise<ChartPoint[]> => {
    const data = await apiGet<ChartPoint[]>("/reports/asset-activity");
    return Array.isArray(data) ? data : [];
  },
  getPieData: async (): Promise<PieSlice[]> => {
    const data = await apiGet<PieSlice[]>("/reports/asset-status");
    return Array.isArray(data) ? data : [];
  },
  getPendingTransfers: async (): Promise<PendingTransfer[]> => {
    const data = await apiGet<{ items: Array<{
      id: string; asset?: { assetTag: string; name: string };
      requestedBy?: { name: string };
      toUser?: { name: string } | null;
      toDepartment?: { name: string } | null;
      createdAt: string;
    }> }>("/transfers?status=REQUESTED");
    return unwrapList(data).map((t, i) => ({
      id: i + 1,
      assetTag: t.asset?.assetTag ?? "",
      assetName: t.asset?.name ?? "Asset",
      from: t.requestedBy?.name ?? "—",
      to: t.toUser?.name ?? t.toDepartment?.name ?? "—",
      dept: t.toDepartment?.name ?? "—",
      requested: timeAgo(t.createdAt),
      _id: t.id,
    }));
  },
  getMaintenanceRequests: async (): Promise<MaintenanceReq[]> => {
    const data = await apiGet<{ items: Array<{
      id: string; description: string; priority: string; status: string;
      asset?: { assetTag: string; name: string };
      raisedBy?: { name: string };
    }> }>("/maintenance?status=PENDING,TECHNICIAN_ASSIGNED,IN_PROGRESS");
    return unwrapList(data).map((r, i) => ({
      id: i + 1,
      assetTag: r.asset?.assetTag ?? "",
      assetName: r.asset?.name ?? "Asset",
      issue: r.description ?? "",
      priority: r.priority ?? "Medium",
      requestedBy: r.raisedBy?.name ?? "—",
      status: MT_STATUS_DISPLAY[r.status] ?? r.status,
      _id: r.id,
    }));
  },
  getOverdueAssets: async (): Promise<OverdueAsset[]> => {
    const d = await apiGet<{ overdueList?: Array<{
      id: string; expectedReturnDate: string;
      asset?: { assetTag: string; name: string };
      holderUser?: { name: string; departmentId?: string | null; department?: { name: string } | null };
      department?: { name: string } | null;
    }> }>("/reports/dashboard");
    const list = d.overdueList ?? [];
    return list.map((o, i) => ({
      id: i + 1,
      assetTag: o.asset?.assetTag ?? "",
      assetName: o.asset?.name ?? "Asset",
      employee: o.holderUser?.name ?? o.department?.name ?? "—",
      daysOverdue: Math.max(1, Math.floor((Date.now() - new Date(o.expectedReturnDate).getTime()) / 86400000)),
      dept: o.holderUser?.department?.name ?? o.department?.name ?? "—",
    }));
  },
  getActivity: async (): Promise<ActivityItem[]> => {
    const data = await apiGet<{ items?: Array<{
      action: string; entityType?: string | null; metadata?: Record<string, unknown> | null;
      createdAt: string; actor?: { name: string } | null;
    }> }>("/activity?take=12");
    return (data.items ?? []).map((a, i) => ({
      id: i + 1,
      text: formatAuditSummary(a),
      actor: a.actor?.name ? formatPersonName(a.actor.name) : "System",
      time: timeAgo(a.createdAt),
      status: statusForAction(a.action),
    }));
  },
  approveTransfer: async (id: string | number): Promise<boolean> => {
    try {
      await apiSend(`/transfers/${id}/approve`, "POST");
      return true;
    } catch { return false; }
  },
  rejectTransfer: async (id: string | number): Promise<boolean> => {
    try {
      await apiSend(`/transfers/${id}/reject`, "POST");
      return true;
    } catch { return false; }
  },
  approveMaintenance: async (id: string | number): Promise<boolean> => {
    try {
      await apiSend(`/maintenance/${id}/approve`, "POST");
      return true;
    } catch { return false; }
  },
};

// =============================================
// HELPERS
// =============================================
const statusDot: Record<string, string> = { success: "bg-success", danger: "bg-danger", warning: "bg-warning", info: "bg-info" };
const priorityStyle: Record<string, string> = {
  High: "bg-danger/20 text-danger border border-danger/30",
  Medium: "bg-warning/20 text-warning border border-warning/30",
  Low: "bg-success/20 text-success border border-success/30",
};

const ChartTooltip = ({ active, payload, label }: ChartTooltipProps) => {
  if (active && payload?.length) return (
    <div className="rounded-xl border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-medium text-ink-muted">{label}</p>
      {payload.map((e, i) => (
        <p key={i} className="flex items-center gap-1.5 text-ink-soft">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: e.color }} />
          <span>{e.name}:</span>
          <span className="font-semibold text-ink">{e.value}</span>
        </p>
      ))}
    </div>
  );
  return null;
};

const PieLegend = ({ data }: { data: PieSlice[] }) => (
  <div className="flex flex-col gap-2 mt-2">
    {data.map((e) => (
      <div key={e.name} className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: e.color }} /><span className="text-ink-muted">{e.name}</span></div>
        <span className="font-semibold text-ink">{e.value}</span>
      </div>
    ))}
  </div>
);

// =============================================
// SUB-COMPONENTS
// =============================================
const KPICard = ({ title, value, trend, icon: Icon, color, iconBg, isOverdue, isPending }: {
  title: string; value: number | undefined; trend: string; icon: LucideIcon; color: string; iconBg: string; isOverdue?: boolean; isPending?: boolean; delay?: number;
}) => (
  <motion.div initial={false}
    className={`relative rounded-2xl p-5 border flex flex-col gap-3 overflow-hidden ${isOverdue ? "bg-danger/10 border-danger/40 shadow-[0_0_24px_rgba(239,68,68,0.15)]" : isPending ? "bg-warning/8 border-warning/30 shadow-[0_0_20px_rgba(245,158,11,0.1)]" : "bg-surface border-line"}`}
  >
    {(isOverdue || isPending) && (
      <div className="absolute top-2 right-2"><span className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${isOverdue ? "bg-danger/20 text-danger border-danger/30" : "bg-warning/20 text-warning border-warning/30"}`}><AlertTriangle size={9} />{isOverdue ? "CRITICAL" : "ACTION NEEDED"}</span></div>
    )}
    <div className="flex items-start justify-between">
      <div><p className={`text-xs font-medium tracking-wide uppercase ${isOverdue ? "text-danger" : isPending ? "text-warning" : "text-ink-muted"}`}>{title}</p><p className={`text-3xl font-bold mt-1 ${isOverdue ? "text-danger" : isPending ? "text-warning" : "text-ink"}`}>{value ?? "\u2014"}</p></div>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${iconBg}`}><Icon size={20} className={color} /></div>
    </div>
    <p className={`text-[11px] ${isOverdue ? "text-danger/70" : isPending ? "text-warning/70" : "text-ink-subtle"}`}>{trend}</p>
  </motion.div>
);

const QuickAction = ({ icon: Icon, label, desc, color, badge, onClick }: {
  icon: LucideIcon; label: string; desc: string; color: string; badge: number; onClick: () => void; delay: number;
}) => (
  <button type="button" onClick={onClick}
    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left group transition-colors hover:bg-surface-3/60"
  >
    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${color} flex-shrink-0`}><Icon size={17} /></div>
    <div className="flex-1 min-w-0">
      <p className="text-sm font-semibold text-ink flex items-center gap-2">{label}
        {badge > 0 && <span className="text-[10px] bg-warning/20 text-warning border border-warning/30 px-1.5 py-0.5 rounded-full font-bold">{badge}</span>}
      </p>
      <p className="text-xs text-ink-subtle truncate">{desc}</p>
    </div>
    <ChevronRight size={15} className="text-ink-faint group-hover:text-info transition-colors flex-shrink-0" />
  </button>
);

const NotifPanel = ({ activity, overdueCount, pendingCount, onClose, onViewAll }: {
  activity: ActivityItem[]; overdueCount: number; pendingCount: number;
  onClose: () => void; onViewAll: () => void;
}) => (
  <motion.div initial={{ opacity: 0, y: -10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.95 }}
    className="absolute top-14 right-0 w-80 bg-surface border border-line rounded-2xl shadow-2xl z-50 overflow-hidden"
  >
    <div className="flex items-center justify-between px-4 py-3 border-b border-line"><span className="text-sm font-semibold text-ink">Notifications</span><button aria-label="Close" onClick={onClose}><X size={14} className="text-ink-muted hover:text-ink" /></button></div>
    {(overdueCount > 0 || pendingCount > 0) && (
      <div className="px-4 py-2 bg-canvas border-b border-line flex flex-col gap-1">
        {overdueCount > 0 && <div className="flex items-center gap-2 text-xs text-danger"><AlertTriangle size={11} />{overdueCount} assets overdue for return</div>}
        {pendingCount > 0 && <div className="flex items-center gap-2 text-xs text-warning"><Hourglass size={11} />{pendingCount} transfers awaiting your approval</div>}
      </div>
    )}
    <div className="max-h-64 overflow-y-auto divide-y divide-line">
      {activity.slice(0, 6).map((a) => (
        <div key={a.id} className="px-4 py-3 hover:bg-surface-3 transition-colors"><div className="flex items-start gap-2"><span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${statusDot[a.status]}`} /><div><p className="text-xs text-ink-soft leading-snug">{a.text}</p><p className="text-[10px] text-ink-subtle mt-0.5">{a.time}</p></div></div></div>
      ))}
    </div>
    <div className="px-4 py-2 border-t border-line">
      <button type="button" onClick={onViewAll} className="text-xs text-info hover:text-info transition-colors">View all notifications</button>
    </div>
  </motion.div>
);

// =============================================
// MAIN COMPONENT
// =============================================
export default function ManagerDashboard({ onNavigate, onSignOut }: ManagerDashboardProps) {
  const [session] = useState<AuthResponse | null>(getSession());
  const [kpi, setKpi] = useState<ManagerKPI | null>(null);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [pieData, setPieData] = useState<PieSlice[]>([]);
  const [pendingTransfers, setPendingTransfers] = useState<PendingTransfer[]>([]);
  const [maintenanceReqs, setMaintenanceReqs] = useState<MaintenanceReq[]>([]);
  const [overdue, setOverdue] = useState<OverdueAsset[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [actionLoading, setActionLoading] = useState<Record<string, string | null>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [showRegister, setShowRegister] = useState(false);

  const isManager =
    session?.user?.role === "ASSET_MANAGER" ||
    session?.user?.role === "DEPARTMENT_HEAD";

  // The organisation-wide charts and the activity feed are manager-only
  // endpoints; a head asking for them would 403 and blank the whole page.
  const isHead = session?.user?.role === "DEPARTMENT_HEAD";

  const showToast = (msg: string, type = "success") => { setToast({ msg, type }); setTimeout(() => setToast(null), 3000); };

  const fetchAll = useCallback(async () => {
    setRefreshing(true);
    setDataError(null);
    try {
      const [k, chart, pie, transfers, maint, ov, act] = await Promise.all([
        apiService.getKPIs(),
        isHead ? Promise.resolve<ChartPoint[]>([]) : apiService.getChartData(),
        isHead ? Promise.resolve<PieSlice[]>([]) : apiService.getPieData(),
        apiService.getPendingTransfers(), apiService.getMaintenanceRequests(),
        apiService.getOverdueAssets(),
        isHead ? Promise.resolve<ActivityItem[]>([]) : apiService.getActivity(),
      ]);
      setKpi(k); setChartData(chart); setPieData(pie);
      setPendingTransfers(transfers); setMaintenanceReqs(maint);
      setOverdue(ov); setActivity(act); setLastUpdated(new Date());
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : "Failed to load dashboard data. Check that the backend is running.",
      );
    } finally { setLoading(false); setRefreshing(false); }
  }, [isHead]);

  // Auto-refresh every 60s — no overlapping requests, nothing while the
  // tab is hidden.
  usePolling(fetchAll, 60_000, isManager);

  // Inline transfer approve/reject
  const handleTransferAction = async (id: string | number, action: string) => {
    setActionLoading((p) => ({ ...p, [String(id)]: action }));
    const ok = action === "approve" ? await apiService.approveTransfer(id) : await apiService.rejectTransfer(id);
    if (ok) {
      setPendingTransfers((p) => p.filter((t) => String(t.id) !== String(id) && t._id !== id));
      setKpi((p) => p ? { ...p, pendingTransfers: Math.max(0, (p.pendingTransfers || 1) - 1) } : p);
      showToast(`Transfer ${action === "approve" ? "approved" : "rejected"} successfully`);
    } else { showToast("Action failed. Please try again.", "error"); }
    setActionLoading((p) => ({ ...p, [String(id)]: null }));
  };

  // Inline maintenance approve
  const handleMaintenanceApprove = async (id: string | number) => {
    const key = `m${String(id)}`;
    setActionLoading((p) => ({ ...p, [key]: "approve" }));
    const ok = await apiService.approveMaintenance(id);
    if (ok) {
      setMaintenanceReqs((p) => p.map((r) => (String(r.id) === String(id) || r._id === id) ? { ...r, status: "Approved" } : r));
      showToast("Maintenance request approved");
    } else { showToast("Approval failed.", "error"); }
    setActionLoading((p) => ({ ...p, [key]: null }));
  };

  // ── Access guard (AFTER all hooks) ──
  if (!isManager) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-surface border border-danger/30 rounded-2xl p-8 text-center max-w-sm">
          <AlertTriangle size={40} className="text-danger mx-auto mb-3" />
          <p className="text-ink font-bold text-lg">Access Denied</p>
          <p className="text-ink-muted text-sm mt-1">This dashboard is restricted to Asset Managers only.</p>
          <button onClick={onSignOut} className="mt-4 px-4 py-2 bg-danger/20 text-danger rounded-lg text-sm hover:bg-danger/30 transition-colors">Sign Out</button>
        </motion.div>
      </div>
    );
  }

  const username = formatPersonName(session?.user?.name) || session?.user?.email?.split("@")[0] || "Manager";
  const totalAssets = pieData.reduce((s, d) => s + d.value, 0);

  const kpiCards = [
    { title: "Assets Available", value: kpi?.assetsAvailable, trend: kpi?.kpiTrends?.assetsAvailable ?? "\u2014", icon: Boxes, color: "text-success", iconBg: "bg-success/10", delay: 0.05 },
    { title: "Assets Allocated", value: kpi?.assetsAllocated, trend: kpi?.kpiTrends?.assetsAllocated ?? "\u2014", icon: Package, color: "text-info", iconBg: "bg-info/10", delay: 0.1 },
    { title: "Under Maintenance", value: kpi?.maintenanceToday, trend: kpi?.kpiTrends?.maintenanceToday ?? "\u2014", icon: Wrench, color: "text-warning", iconBg: "bg-warning/10", delay: 0.15 },
    { title: "Active Bookings", value: kpi?.activeBookings, trend: kpi?.kpiTrends?.activeBookings ?? "\u2014", icon: CalendarCheck, color: "text-violet", iconBg: "bg-violet/10", delay: 0.2 },
    { title: "Pending Transfers", value: kpi?.pendingTransfers, trend: kpi?.kpiTrends?.pendingTransfers ?? "\u2014", icon: ArrowLeftRight, color: "text-warning", iconBg: "bg-warning/10", isPending: true, delay: 0.25 },
    { title: "Upcoming Returns", value: kpi?.upcomingReturns, trend: kpi?.kpiTrends?.upcomingReturns ?? "\u2014", icon: Clock, color: "text-cyan-400", iconBg: "bg-cyan-400/10", delay: 0.3 },
    { title: "Overdue Returns", value: kpi?.overdueReturns, trend: kpi?.kpiTrends?.overdueReturns ?? "\u2014", icon: AlertTriangle, color: "text-danger", iconBg: "bg-danger/10", isOverdue: true, delay: 0.35 },
  ];

  const quickActions = [
    { icon: Plus, label: "Register Asset", badge: 0, desc: "Log new equipment into the system", color: "bg-surface-3 text-ink", onClick: () => setShowRegister(true), delay: 0 },
    { icon: ShieldCheck, label: "Approve Transfers", badge: kpi?.pendingTransfers ?? 0, desc: "Review & approve pending transfer requests", color: "bg-surface-3 text-ink", onClick: () => onNavigate("transfers"), delay: 0 },
    { icon: ClipboardCheck, label: "Approve Maintenance", badge: maintenanceReqs.filter((m) => m.status === "Pending").length, desc: "Approve pending repair requests", color: "bg-surface-3 text-ink", onClick: () => onNavigate("maintenance"), delay: 0 },
    { icon: CalendarCheck, label: "Book a Resource", badge: 0, desc: "Reserve shared spaces & equipment", color: "bg-surface-3 text-ink", onClick: () => onNavigate("booking"), delay: 0 },
    { icon: Wrench, label: "Raise Maintenance", badge: 0, desc: "Flag broken equipment for repair", color: "bg-surface-3 text-ink", onClick: () => onNavigate("maintenance"), delay: 0 },
  ];

  return (
    <div className="w-full space-y-6">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] px-5 py-3 rounded-xl text-sm font-medium shadow-xl border ${toast.type === "error" ? "bg-danger/25 border-danger/40 text-danger" : "bg-success/25 border-success/40 text-success"}`}
          >{toast.type === "error" ? <X size={14} className="inline mr-1.5" /> : <CheckCircle2 size={14} className="inline mr-1.5" />}{toast.msg}</motion.div>
        )}
      </AnimatePresence>

      {/* Data Error Banner */}
      {dataError && (
        <div className="flex items-center gap-3 bg-danger/10 border border-danger/30 rounded-2xl px-5 py-3">
          <AlertTriangle size={16} className="text-danger flex-shrink-0" />
          <p className="text-sm text-danger flex-1">{dataError}</p>
          <button
            aria-label="Refresh"
            onClick={() => void withFreshReads(fetchAll)}
            className="text-xs bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30 px-3 py-1.5 rounded-lg transition-colors flex-shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Welcome Bar + Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">Overview</h1>
          <p className="text-xs text-ink-subtle mt-1">{username} &middot; {isHead ? "Department operational view" : "Organization-wide operational view"}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:block text-[11px] text-ink-faint">Updated {lastUpdated.toLocaleTimeString()}</span>
          <button aria-label="Refresh" onClick={() => void withFreshReads(fetchAll)} disabled={refreshing} className="p-2 rounded-lg bg-surface border border-line hover:border-info/40 transition-colors"><RefreshCw size={14} className={`text-ink-muted ${refreshing ? "animate-spin" : ""}`} /></button>
          <div className="relative">
            <button onClick={() => setShowNotif((v) => !v)} className="relative p-2 rounded-lg bg-surface border border-line hover:border-info/40 transition-colors">
              <Bell size={16} className="text-ink-muted" />
              {((kpi?.overdueReturns ?? 0) + (kpi?.pendingTransfers ?? 0)) > 0 && <span className="absolute -top-1 -right-1 w-4 h-4 bg-warning text-white text-[9px] font-bold rounded-full flex items-center justify-center">{(kpi?.overdueReturns ?? 0) + (kpi?.pendingTransfers ?? 0)}</span>}
            </button>
            <AnimatePresence>{showNotif && <NotifPanel activity={activity} overdueCount={kpi?.overdueReturns ?? 0} pendingCount={kpi?.pendingTransfers ?? 0}
            onClose={() => setShowNotif(false)}
            onViewAll={() => { setShowNotif(false); onNavigate("activity"); }} />}</AnimatePresence>
          </div>
          <div className="flex items-center gap-2 bg-surface border border-line rounded-xl px-3 py-1.5">
            <div className="w-6 h-6 rounded-full bg-info flex items-center justify-center text-[10px] font-bold text-white">{username[0]?.toUpperCase()}</div>
            <span className="text-xs text-ink-soft hidden sm:block">{session?.user.email}</span>
            <span className="text-[10px] bg-surface-3 text-ink-muted px-2 py-0.5 rounded-full font-medium">{isHead ? "Department Head" : "Asset Manager"}</span>
          </div>
        </div>
      </div>

      {/* Alert Banners */}
      <AnimatePresence>
        {!loading && (kpi?.overdueReturns ?? 0) > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="bg-danger/12 border border-danger/40 rounded-2xl px-5 py-3 flex items-center gap-3">
            <AlertTriangle size={17} className="text-danger flex-shrink-0" /><p className="text-sm text-danger"><span className="font-bold text-danger">{kpi?.overdueReturns} assets</span> are overdue for return. Follow up immediately.</p>
            <button onClick={() => onNavigate("allocations")} className="ml-auto text-xs bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30 px-3 py-1 rounded-lg transition-colors flex-shrink-0">View All &#8594;</button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {!loading && (kpi?.pendingTransfers ?? 0) > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="bg-warning/10 border border-warning/30 rounded-2xl px-5 py-3 flex items-center gap-3">
            <Hourglass size={17} className="text-warning flex-shrink-0" /><p className="text-sm text-warning"><span className="font-bold text-warning">{kpi?.pendingTransfers} transfer requests</span> are awaiting your approval.</p>
            <button onClick={() => onNavigate("transfers")} className="ml-auto text-xs bg-warning/20 hover:bg-warning/30 text-warning border border-warning/30 px-3 py-1 rounded-lg transition-colors flex-shrink-0">Review &#8594;</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="bg-surface border border-line rounded-2xl p-5 h-32 animate-pulse" />)}</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">{kpiCards.map((c, i) => <KPICard key={i} {...c} />)}</div>
      )}

      {/* Chart + Pie + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <motion.div initial={false} className="lg:col-span-2 flex flex-col bg-surface border border-line rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="text-sm font-semibold text-ink">Asset Activity Overview</h2><p className="text-xs text-ink-subtle">Allocated vs available assets &mdash; last 8 days</p></div>
            <span className="rounded-lg border border-line bg-canvas px-2 py-1 text-[11px] text-ink-faint">{new Date().toLocaleString("default", { month: "long", year: "numeric" })}</span>
          </div>
          {isHead ? (
            <p className="py-12 text-center text-xs text-ink-subtle">Organization-wide charts are limited to asset managers.</p>
          ) : loading && chartData.length === 0 ? (
            <div className="min-h-[220px] flex-1 rounded-xl bg-surface-3/50 animate-pulse" />
          ) : chartData.length === 0 || chartData.every((p) => p.allocated === 0 && p.available === 0) ? (
            <div className="flex min-h-[220px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line text-center">
              <Boxes size={26} className="mb-2 text-ink-faint" />
              <p className="text-sm font-medium text-ink-soft">No asset activity yet</p>
              <p className="mt-1 text-xs text-ink-subtle">Allocated and available assets will show here.</p>
            </div>
          ) : (
          <div className="min-h-[220px] flex-1"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={6} barCategoryGap="30%" margin={{ top: 20, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" vertical={false} /><XAxis dataKey="date" tick={{ fill: "hsl(var(--chart-tick))", fontSize: 11 }} axisLine={false} tickLine={false} tickMargin={8} minTickGap={8} /><YAxis allowDecimals={false} domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.25) + 1)]} tick={{ fill: "hsl(var(--chart-tick))", fontSize: 11 }} axisLine={false} tickLine={false} width={34} /><Tooltip cursor={{ fill: "hsl(var(--surface-3))", opacity: 0.5 }} content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="circle" iconSize={8} formatter={(v) => <span className="text-ink-muted">{v}</span>} /><Bar dataKey="allocated" name="Allocated" fill="hsl(var(--chart-1))" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={false}><LabelList dataKey="allocated" position="top" fill="hsl(var(--chart-tick))" fontSize={10} /></Bar><Bar dataKey="available" name="Available" fill="hsl(var(--chart-3))" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={false}><LabelList dataKey="available" position="top" fill="hsl(var(--chart-tick))" fontSize={10} /></Bar></BarChart></ResponsiveContainer></div>
          )}
        </motion.div>
        <div className="flex flex-col gap-4">
          <motion.div initial={false} className="bg-surface border border-line rounded-2xl p-5">
            <h2 className="text-sm font-semibold text-ink mb-3">Asset Status Breakdown</h2>
            {isHead ? (
              <p className="py-6 text-center text-xs text-ink-subtle">Limited to asset managers.</p>
            ) : (
            <div className="flex items-center gap-4">
              <div className="relative flex-shrink-0"><PieChart width={100} height={100}><Pie data={pieData} cx={45} cy={45} innerRadius={28} outerRadius={45} dataKey="value" paddingAngle={3}>{pieData.map((e, i) => <Cell key={i} fill={e.color} />)}</Pie></PieChart><div className="absolute inset-0 flex items-center justify-center"><span className="text-[11px] font-bold text-ink">{totalAssets}</span></div></div>
              <PieLegend data={pieData} />
            </div>
            )}
          </motion.div>
          <div className="bg-surface border border-line rounded-2xl p-4 flex flex-col gap-1">
            <div className="flex items-center gap-2 mb-1 px-1"><Zap size={13} className="text-ink-muted" /><h2 className="text-sm font-semibold text-ink">Quick Actions</h2></div>
            <div className="divide-y divide-line/60">{quickActions.map((a, i) => <QuickAction key={i} {...a} />)}</div>
          </div>
        </div>
      </div>

      {/* Pending Transfers + Maintenance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.div initial={false} className="bg-surface border border-warning/20 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <div className="flex items-center gap-2"><ArrowLeftRight size={15} className="text-warning" /><h2 className="text-sm font-semibold text-ink">Pending Transfers</h2><span className="text-[10px] bg-warning/20 text-warning border border-warning/30 px-2 py-0.5 rounded-full font-bold">{pendingTransfers.length}</span></div>
            <button onClick={() => onNavigate("transfers")} className="text-xs text-info hover:text-info transition-colors">View all &#8594;</button>
          </div>
          <div className="divide-y divide-line max-h-72 overflow-y-auto">
            {pendingTransfers.map((t) => (
              <div key={t.id} className="px-5 py-3 hover:bg-surface-3 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">{t.assetName}<span className="ml-1.5 text-ink-subtle font-normal">{t.assetTag}</span></p>
                    <p className="text-[11px] text-ink-muted mt-0.5"><span className="text-ink-soft">{t.from}</span><span className="mx-1.5 text-ink-faint">&#8594;</span><span className="text-ink-soft">{t.to}</span><span className="ml-1.5 text-ink-faint">&middot; {t.dept}</span></p>
                    <p className="text-[10px] text-ink-faint mt-0.5">{t.requested}</p>
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button disabled={!!actionLoading[String(t.id)]} onClick={() => handleTransferAction(t._id ?? t.id, "approve")} className="px-2.5 py-1 text-[11px] font-semibold bg-success/20 text-success border border-success/30 rounded-lg hover:bg-success/30 transition-colors disabled:opacity-50">{actionLoading[String(t.id)] === "approve" ? "..." : "Approve"}</button>
                    <button disabled={!!actionLoading[String(t.id)]} onClick={() => handleTransferAction(t._id ?? t.id, "reject")} className="px-2.5 py-1 text-[11px] font-semibold bg-danger/20 text-danger border border-danger/30 rounded-lg hover:bg-danger/30 transition-colors disabled:opacity-50">{actionLoading[String(t.id)] === "reject" ? "..." : "Reject"}</button>
                  </div>
                </div>
              </div>
            ))}
            {!loading && pendingTransfers.length === 0 && <div className="py-8 text-center text-ink-subtle text-xs"><CheckCircle2 size={22} className="mx-auto mb-2 text-success" />No pending transfers. All clear!</div>}
          </div>
        </motion.div>

        <motion.div initial={false} className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <div className="flex items-center gap-2"><Wrench size={15} className="text-warning" /><h2 className="text-sm font-semibold text-ink">Maintenance Requests</h2><span className="text-[10px] bg-info/20 text-info border border-info/30 px-2 py-0.5 rounded-full font-bold">{maintenanceReqs.length}</span></div>
            <button onClick={() => onNavigate("maintenance")} className="text-xs text-info hover:text-info transition-colors">View all &#8594;</button>
          </div>
          <div className="divide-y divide-line max-h-72 overflow-y-auto">
            {maintenanceReqs.map((m) => (
              <div key={m.id} className="px-5 py-3 hover:bg-surface-3 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap"><p className="text-xs font-semibold text-ink">{m.assetName}</p><span className="text-ink-subtle text-[11px]">{m.assetTag}</span><span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${priorityStyle[m.priority]}`}>{m.priority}</span></div>
                    <p className="text-[11px] text-ink-muted mt-0.5 truncate">{m.issue}</p>
                    <p className="text-[10px] text-ink-faint mt-0.5">By {m.requestedBy}</p>
                  </div>
                  <div className="flex-shrink-0">
                    {m.status === "Pending" ? (
                      <button disabled={!!actionLoading[`m${m.id}`]} onClick={() => handleMaintenanceApprove(m._id ?? m.id)} className="px-2.5 py-1 text-[11px] font-semibold bg-info/20 text-info border border-info/30 rounded-lg hover:bg-info/30 transition-colors disabled:opacity-50">{actionLoading[`m${m.id}`] ? "..." : "Approve"}</button>
                    ) : (
                      <span className="text-[11px] bg-success/10 text-success border border-success/30 px-2 py-1 rounded-lg">{m.status}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {!loading && maintenanceReqs.length === 0 && <div className="py-8 text-center text-ink-subtle text-xs"><CheckCircle2 size={22} className="mx-auto mb-2 text-success" />No pending maintenance requests.</div>}
          </div>
        </motion.div>
      </div>

      {/* Overdue + Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.div initial={false} className="bg-surface border border-danger/20 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line"><div className="flex items-center gap-2"><FileWarning size={15} className="text-danger" /><h2 className="text-sm font-semibold text-ink">Overdue Returns</h2><span className="text-[10px] bg-danger/20 text-danger border border-danger/30 px-2 py-0.5 rounded-full font-bold">{overdue.length}</span></div><button onClick={() => onNavigate("allocations")} className="text-xs text-info hover:text-info transition-colors">View all &#8594;</button></div>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-ink-subtle border-b border-line"><th className="px-5 py-2.5 text-left font-medium">Asset</th><th className="px-3 py-2.5 text-left font-medium">Employee</th><th className="px-3 py-2.5 text-left font-medium">Dept</th><th className="px-3 py-2.5 text-left font-medium">Late</th></tr></thead><tbody className="divide-y divide-line">{overdue.map((r) => (<tr key={r.id} className="hover:bg-surface-3 transition-colors"><td className="px-5 py-3"><p className="font-semibold text-ink">{r.assetName}</p><p className="text-ink-subtle">{r.assetTag}</p></td><td className="px-3 py-3 text-ink-soft">{r.employee}</td><td className="px-3 py-3 text-ink-subtle">{r.dept}</td><td className="px-3 py-3"><span className={`px-2 py-1 rounded-full font-bold text-[11px] ${r.daysOverdue >= 7 ? "bg-danger/20 text-danger" : r.daysOverdue >= 3 ? "bg-warning/20 text-warning" : "bg-warning/20 text-warning"}`}>+{r.daysOverdue}d</span></td></tr>))}</tbody></table>
            {!loading && overdue.length === 0 && <div className="py-8 text-center text-ink-subtle text-xs"><CheckCircle2 size={24} className="mx-auto mb-2 text-success" />No overdue returns!</div>}
          </div>
        </motion.div>

        <motion.div initial={false} className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line"><div className="flex items-center gap-2"><Activity size={15} className="text-info" /><h2 className="text-sm font-semibold text-ink">Recent Activity</h2></div><button onClick={() => onNavigate("activity")} className="text-xs text-info hover:text-info transition-colors">View all &#8594;</button></div>
          <div className="divide-y divide-line max-h-72 overflow-y-auto">
            {isHead && (
              <p className="px-5 py-8 text-center text-xs text-ink-subtle">Activity history is limited to asset managers.</p>
            )}
            {!isHead && loading && activity.length === 0 && (
              <div className="px-5 py-4 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-10 rounded-lg bg-surface-3/60 animate-pulse" />
                ))}
              </div>
            )}
            {!isHead && !loading && activity.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-ink-subtle">No recent activity.</p>
            )}
            {!isHead && activity.map((item) => (
              <button type="button" key={item.id} onClick={() => onNavigate("activity")} className="w-full text-left px-5 py-3.5 flex items-start gap-3 hover:bg-surface-3 transition-colors">
                <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${statusDot[item.status]}`} /><div className="flex-1 min-w-0"><p className="text-xs font-medium text-ink leading-snug">{item.text}</p><p className="text-[11px] text-ink-subtle mt-0.5">{item.actor} &middot; {item.time}</p></div>
              </button>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Register Asset Modal */}
      <RegisterAssetModal
        open={showRegister}
        onClose={() => setShowRegister(false)}
        onSuccess={(asset) => {
          setShowRegister(false);
          showToast(`"${asset.name}" registered with tag ${asset.assetTag}`);
          void fetchAll();
        }}
      />

      {/* Footer */}
      <div className="text-center text-[11px] text-ink pb-2">AssetFlow ERP &middot; {isHead ? "Department Head Portal" : "Asset Manager Portal"} &middot; Last updated {lastUpdated.toLocaleTimeString()}</div>
    </div>
  );
}
