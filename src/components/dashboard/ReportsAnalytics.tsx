import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Download,
  TrendingUp,
  PieChart,
  BarChart2,
  Activity,
  AlertCircle,
  Calendar,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart as RechartsPie,
  Pie,
  Cell,
  LabelList,
} from "recharts";
import { apiGet, authHeaders, BASE_URL } from "@/lib/api";

interface KPIs {
  totalAssets: number;
  utilizationRate: number;
  maintenancePending: number;
  activeBookings: number;
}

interface TrendPoint {
  month: string;
  rate: number;
}

interface DeptAllocation {
  dept: string;
  count: number;
}

interface AssetStatus {
  name: string;
  value: number;
  color: string;
}

interface HeatmapCell {
  day: string;
  hour: string;
  intensity: number;
}

interface AnalyticsData {
  kpis: KPIs;
  utilizationTrend: TrendPoint[];
  departmentAllocations: DeptAllocation[];
  assetStatus: AssetStatus[];
  bookingHeatmap: HeatmapCell[][];
}

/**
 * The chart tooltip.
 *
 * It used to be declared *inside* the component, so a new function was
 * created on every render — Recharts then treated it as a new component and
 * remounted the tooltip each time the page re-rendered. At module scope it
 * is created once.
 */
function ChartTooltip({
  active,
  payload,
  label,
  suffix = "",
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
  suffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-surface-2 border border-line p-3 rounded-lg shadow-xl">
      <p className="text-ink-muted text-xs mb-1 font-semibold">{label}</p>
      <p className="text-ink font-bold text-sm">
        {payload[0].value}
        {suffix}
      </p>
    </div>
  );
}

/** The range buttons' labels and the window each one asks the API for. */
const RANGE_PARAM: Record<string, string> = {
  "Last 30 Days": "30d",
  "Last 6 Months": "6m",
  "Year to Date": "ytd",
  "All Time": "all",
};

export default function ReportsAnalytics() {
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState("Last 6 Months");

  // ==========================================
  // BACKEND INTEGRATION: Fetch Analytics Data
  // ==========================================
  useEffect(() => {
    const fetchAnalytics = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const data = await apiGet<AnalyticsData>(
          `/reports/analytics?range=${RANGE_PARAM[timeRange] ?? "6m"}`
        );
        setAnalyticsData(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load analytics dashboard."
        );
      } finally {
        setIsLoading(false);
      }
    };

    void fetchAnalytics();
  }, [timeRange]);

  // ── Export: download the real asset CSV from the backend ──
  const handleExport = async () => {
    try {
      const res = await fetch(`${BASE_URL}/reports/export/assets.csv`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `assetflow-assets-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed. Is the backend running?");
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* --- Page Header --- */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink tracking-tight">
            Reports & Analytics
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Actionable insights into asset utilization and organizational
            efficiency.
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleExport}
          className="flex items-center gap-2 bg-surface-2 border border-line hover:bg-surface-3 text-ink px-5 py-2.5 rounded-xl text-sm font-medium shadow-lg transition-all"
        >
          <Download size={18} />
          Export CSV Report
        </motion.button>
      </div>

      {/* --- Filters --- */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center">
        <div className="flex p-1 bg-surface-2 border border-line/80 rounded-xl w-full lg:w-auto overflow-x-auto">
          {[
            "Last 30 Days",
            "Last 6 Months",
            "Year to Date",
            "All Time",
          ].map((range) => (
            <button
              key={range}
              onClick={() => setTimeRange(range)}
              className={`whitespace-nowrap px-6 py-2 rounded-lg text-sm font-medium transition-all ${
                timeRange === range
                  ? "bg-surface-3 text-ink shadow-sm"
                  : "text-ink-muted hover:text-ink hover:bg-surface-3/50"
              }`}
            >
              {range}
            </button>
          ))}
        </div>
      </div>

      {/* --- Error State --- */}
      {error && (
        <div role="alert" className="bg-danger/10 border border-danger/20 rounded-xl p-4 flex items-center gap-4 text-danger">
          <AlertCircle size={20} />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* --- Loading Skeletons --- */}
      {isLoading && !error && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-28 bg-surface-2 rounded-2xl border border-line animate-pulse"
              ></div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="h-80 bg-surface-2 rounded-2xl border border-line animate-pulse lg:col-span-2"></div>
            <div className="h-80 bg-surface-2 rounded-2xl border border-line animate-pulse"></div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-80 bg-surface-2 rounded-2xl border border-line animate-pulse"></div>
            <div className="h-80 bg-surface-2 rounded-2xl border border-line animate-pulse"></div>
          </div>
        </div>
      )}

      {/* --- Analytics Content --- */}
      {!isLoading && !error && analyticsData && (
        <div className="space-y-6">
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl relative overflow-hidden group">
              <div className="absolute -right-6 -top-6 w-24 h-24 bg-info/10 rounded-full blur-2xl group-hover:bg-info/20 transition-all"></div>
              <p className="text-sm font-medium text-ink-muted uppercase tracking-wider mb-2">
                Total Assets
              </p>
              <h3 className="text-3xl font-bold text-ink">
                {analyticsData.kpis.totalAssets}
              </h3>
            </div>

            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl relative overflow-hidden group">
              <div className="absolute -right-6 -top-6 w-24 h-24 bg-success/10 rounded-full blur-2xl group-hover:bg-success/20 transition-all"></div>
              <p className="text-sm font-medium text-ink-muted uppercase tracking-wider mb-2">
                Overall Utilization
              </p>
              <div className="flex items-end gap-2">
                <h3 className="text-3xl font-bold text-success">
                  {analyticsData.kpis.utilizationRate}%
                </h3>
                <TrendingUp size={20} className="text-success mb-1" />
              </div>
            </div>

            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl relative overflow-hidden group">
              <div className="absolute -right-6 -top-6 w-24 h-24 bg-warning/10 rounded-full blur-2xl group-hover:bg-warning/20 transition-all"></div>
              <p className="text-sm font-medium text-ink-muted uppercase tracking-wider mb-2">
                Pending Maintenance
              </p>
              <h3 className="text-3xl font-bold text-warning">
                {analyticsData.kpis.maintenancePending}
              </h3>
            </div>

            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl relative overflow-hidden group">
              <div className="absolute -right-6 -top-6 w-24 h-24 bg-violet/10 rounded-full blur-2xl group-hover:bg-violet/20 transition-all"></div>
              <p className="text-sm font-medium text-ink-muted uppercase tracking-wider mb-2">
                Active Bookings
              </p>
              <h3 className="text-3xl font-bold text-violet">
                {analyticsData.kpis.activeBookings}
              </h3>
            </div>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Utilization Trend Area Chart */}
            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl lg:col-span-2">
              <div className="flex items-center gap-2 mb-6">
                <div className="p-2 bg-info/10 text-info rounded-lg">
                  <Activity size={18} />
                </div>
                <h3 className="text-lg font-semibold text-ink">
                  Utilization Trend
                </h3>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={analyticsData.utilizationTrend}
                    margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="colorRate"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop offset="5%" stopColor="hsl(var(--chart-1))" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="hsl(var(--chart-grid))"
                    />
                    <XAxis
                      dataKey="month"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "hsl(var(--chart-tick))", fontSize: 11 }}
                      dy={8}
                    />
                    <YAxis
                      domain={[0, (max: number) => Math.max(10, Math.ceil((max * 1.2) / 10) * 10)]}
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                      tick={{ fill: "hsl(var(--chart-tick))", fontSize: 11 }}
                    />
                    <Tooltip
                      content={<ChartTooltip suffix="%" />}
                      cursor={{ stroke: "hsl(var(--chart-tick))", strokeDasharray: "3 3" }}
                    />
                    <Area
                      type="linear"
                      dataKey="rate"
                      name="Utilization"
                      stroke="hsl(var(--chart-1))"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: "hsl(var(--chart-1))" }}
                      activeDot={{ r: 5 }}
                      fill="url(#colorRate)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Asset Status Donut Chart */}
            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl">
              <div className="flex items-center gap-2 mb-2">
                <div className="p-2 bg-success/10 text-success rounded-lg">
                  <PieChart size={18} />
                </div>
                <h3 className="text-lg font-semibold text-ink">
                  Status Breakdown
                </h3>
              </div>
              <div className="h-48 w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <RechartsPie>
                    <Pie
                      data={analyticsData.assetStatus}
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={2}
                      dataKey="value"
                      stroke="none"
                    >
                      {analyticsData.assetStatus.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </RechartsPie>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-2">
                  <span className="text-2xl font-bold text-ink">
                    {analyticsData.kpis.totalAssets}
                  </span>
                  <span className="text-[10px] text-ink-subtle uppercase tracking-wider">
                    Assets
                  </span>
                </div>
              </div>

              {/* Custom Legend */}
              <div className="grid grid-cols-2 gap-3 mt-2">
                {analyticsData.assetStatus.map((stat, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: stat.color }}
                    ></div>
                    <span className="text-ink-muted">{stat.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Department Allocations Bar Chart */}
            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl">
              <div className="flex items-center gap-2 mb-6">
                <div className="p-2 bg-violet/10 text-violet rounded-lg">
                  <BarChart2 size={18} />
                </div>
                <h3 className="text-lg font-semibold text-ink">
                  Department Allocations
                </h3>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analyticsData.departmentAllocations}
                    layout="vertical"
                    margin={{ top: 4, right: 32, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      vertical={true}
                      stroke="hsl(var(--chart-grid))"
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      domain={[0, (max: number) => Math.max(2, Math.ceil(max * 1.2) + 1)]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "hsl(var(--chart-tick))", fontSize: 11 }}
                    />
                    <YAxis
                      dataKey="dept"
                      type="category"
                      width={96}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "hsl(var(--chart-tick))", fontSize: 12 }}
                    />
                    <Tooltip
                      content={<ChartTooltip />}
                      cursor={{ fill: "hsl(var(--surface-3))", opacity: 0.5 }}
                    />
                    <Bar
                      dataKey="count"
                      name="Assets"
                      fill="hsl(var(--chart-1))"
                      radius={[0, 6, 6, 0]}
                      barSize={22}
                      isAnimationActive={false}
                    >
                      <LabelList dataKey="count" position="right" fill="hsl(var(--chart-tick))" fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Booking Heatmap (Custom Grid) */}
            <div className="bg-surface-2 border border-line/80 rounded-2xl p-6 shadow-xl flex flex-col">
              {(() => {
                const rows = analyticsData.bookingHeatmap ?? [];
                const colCount = Math.max(1, ...rows.map((r) => r.length));
                const allCells = rows.flat();
                const maxIntensity = Math.max(0, ...allCells.map((c) => c.intensity || 0));
                const isAllZero = maxIntensity === 0;
                const hourLabels = (rows[0] ?? []).map((c) => c.hour);
                const colTemplate = `repeat(${colCount}, minmax(0, 1fr))`;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-surface-3 text-ink-muted rounded-lg">
                          <Calendar size={16} />
                        </div>
                        <h3 className="text-base font-semibold text-ink">
                          Resource Booking Heatmap
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-ink-subtle">
                        <span>Low</span>
                        {[0.15, 0.35, 0.55, 0.78, 1].map((a) => (
                          <span
                            key={a}
                            className="h-2.5 w-2.5 rounded-[3px] border border-line/40"
                            style={{ backgroundColor: `hsl(var(--chart-1) / ${a})` }}
                          />
                        ))}
                        <span>High</span>
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col justify-center">
                      <div className="space-y-1.5">
                        {rows.map((dayData, dIdx) => {
                          const dayLabel = dayData[0]?.day || ["Mon", "Tue", "Wed", "Thu", "Fri"][dIdx] || "";
                          return (
                            <div key={dIdx} className="flex items-center">
                              <span className="w-11 shrink-0 pr-2 text-xs font-medium text-ink-muted">
                                {dayLabel}
                              </span>
                              <div
                                className="flex-1 grid gap-1.5"
                                style={{ gridTemplateColumns: colTemplate }}
                              >
                                {dayData.map((hourData, hIdx) => {
                                  const ratio = maxIntensity > 0 ? hourData.intensity / maxIntensity : 0;
                                  const bg = isAllZero
                                    ? "hsl(var(--surface-3))"
                                    : hourData.intensity <= 0
                                    ? "hsl(var(--chart-1) / 0.08)"
                                    : `hsl(var(--chart-1) / ${(0.22 + ratio * 0.78).toFixed(2)})`;
                                  return (
                                    <div
                                      key={hIdx}
                                      title={`${hourData.day} ${hourData.hour}: ${hourData.intensity} booking${hourData.intensity === 1 ? "" : "s"}`}
                                      className="h-9 w-full rounded-md border border-line/40 transition-transform hover:scale-[1.04]"
                                      style={{ backgroundColor: bg }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Aligned X-axis hour labels */}
                      <div className="flex mt-2.5">
                        <div className="w-11 shrink-0" />
                        <div
                          className="flex-1 grid gap-1.5"
                          style={{ gridTemplateColumns: colTemplate }}
                        >
                          {Array.from({ length: colCount }).map((_, i) => {
                            const raw = hourLabels[i] ?? "";
                            const m = raw.match(/^(\d{1,2})/);
                            let label = raw;
                            if (m) {
                              const h = Number(m[1]);
                              label = `${h % 12 || 12}${h >= 12 ? "PM" : "AM"}`;
                            }
                            return (
                              <span key={i} className="text-center text-[10px] font-medium text-ink-subtle">
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {isAllZero && (
                        <p className="mt-3 text-center text-xs text-ink-subtle">
                          No resource bookings recorded in this date range yet.
                        </p>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
