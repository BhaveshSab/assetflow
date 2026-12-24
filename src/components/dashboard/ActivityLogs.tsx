import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity as ActivityIcon,
  Search,
  AlertCircle,
  Clock,
  User,
  X,
  FileJson,
  Fingerprint,
  Box,
  ChevronRight,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import {
  formatAuditSummary,
  formatPersonName,
  formatRoleLabel,
  formatTimeAgo,
  humanizeAction,
} from "@/lib/displayFormat";

interface LogEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  actor?: { name: string; email: string } | null;
  createdAt: string;
}

const actionColor = (action: string): string => {
  if (action.includes("overdue") || action.includes("reject")) return "bg-danger/10 text-danger border-danger/20";
  if (action.includes("maintenance") || action.includes("transfer")) return "bg-warning/10 text-warning border-warning/20";
  return "bg-surface-3 text-ink-muted border-line";
};

const timeAgo = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

// ─────────────────────────────────────────────────────────────
// DETAIL DRAWER — full record for one log entry
// ─────────────────────────────────────────────────────────────
const DetailDrawer = ({ item, onClose }: { item: LogEntry | null; onClose: () => void }) => {
  if (!item) return null;

  const pretty = (value: unknown): string => {
    if (value === null || value === undefined) return "—";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  };

  const metaEntries = item.metadata
    ? Object.entries(item.metadata)
    : [];

  return (
    <AnimatePresence>
      {item && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90]"
            onClick={onClose}
          />
          {/* Drawer */}
          <motion.aside
            initial={{ x: 420, opacity: 0.5 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 420, opacity: 0 }}
            transition={{ type: "spring" as const, stiffness: 320, damping: 32 }}
            className="fixed top-0 right-0 h-full w-full max-w-md bg-surface-2 border-l border-line/70 shadow-2xl z-[100] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-line flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-info/15 flex items-center justify-center">
                  <FileJson size={16} className="text-info" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-ink">Activity Detail</h2>
                  <p className="text-[11px] text-ink-subtle">Full audit record</p>
                </div>
              </div>
              <button aria-label="Close" onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-3/50 transition-colors">
                <X size={16} className="text-ink-muted" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Action */}
              <div>
                <p className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest mb-1.5">Action</p>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${actionColor(item.action)}`}>
                  {humanizeAction(item.action)}
                </span>
                <p className="mt-2 text-xs text-ink-soft">{formatAuditSummary(item)}</p>
              </div>

              {/* Actor + timestamp */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-canvas border border-line rounded-xl px-4 py-3">
                  <p className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest mb-1 flex items-center gap-1">
                    <User size={10} /> Actor
                  </p>
                  <p className="text-sm font-semibold text-ink">{item.actor?.name ? formatPersonName(item.actor.name) : "System"}</p>
                  {item.actor?.email && (
                    <p className="text-[11px] text-ink-subtle truncate">{item.actor.email}</p>
                  )}
                </div>
                <div className="bg-canvas border border-line rounded-xl px-4 py-3">
                  <p className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest mb-1 flex items-center gap-1">
                    <Clock size={10} /> When
                  </p>
                  <p className="text-sm font-semibold text-ink">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-ink-subtle">{timeAgo(item.createdAt)}</p>
                </div>
              </div>

              {/* Entity */}
              <div>
                <p className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest mb-1.5 flex items-center gap-1">
                  <Box size={10} /> Entity
                </p>
                <div className="bg-canvas border border-line rounded-xl px-4 py-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-subtle">Type</span>
                    <span className="text-ink font-medium">{item.entityType ? formatRoleLabel(item.entityType) : "System"}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-subtle">ID</span>
                    <span className="text-ink font-mono text-[11px]">{item.entityId ?? "—"}</span>
                  </div>
                </div>
              </div>

              {/* Metadata */}
              <div>
                <p className="text-[10px] font-bold text-ink-subtle uppercase tracking-widest mb-1.5 flex items-center gap-1">
                  <Fingerprint size={10} /> Metadata
                </p>
                {metaEntries.length === 0 ? (
                  <div className="bg-canvas border border-line rounded-xl px-4 py-3 text-xs text-ink-faint">
                    No additional metadata recorded
                  </div>
                ) : (
                  <div className="bg-canvas border border-line rounded-xl overflow-hidden divide-y divide-line/60">
                    {metaEntries.map(([key, value]) => (
                      <div key={key} className="px-4 py-2.5">
                        <p className="text-[10px] font-bold text-ink-muted uppercase tracking-wide mb-0.5">{key}</p>
                        <pre className="text-[11px] text-ink-soft font-mono whitespace-pre-wrap break-all leading-relaxed">
                          {pretty(value)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────
export default function ActivityLogs() {
  const [items, setItems] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<LogEntry | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiGet<{ items: LogEntry[]; total: number }>("/activity");
        setItems(data.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load activity");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const filtered = items.filter((item) => {
    const q = search.toLowerCase();
    return (
      !q ||
      item.action.toLowerCase().includes(q) ||
      humanizeAction(item.action).toLowerCase().includes(q) ||
      formatAuditSummary(item).toLowerCase().includes(q) ||
      (item.entityType ?? "").toLowerCase().includes(q) ||
      (item.actor?.name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink tracking-tight">Activity Logs</h1>
          <p className="text-sm text-ink-muted mt-1">
            Immutable audit trail of every action across the system.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actions, entities, actors…"
            className="w-full bg-surface-2 border border-line text-ink text-sm rounded-xl pl-9 pr-4 py-2.5 outline-none focus:border-info/50 placeholder:text-ink-faint"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-danger/10 border border-danger/20 rounded-xl p-4 flex items-center gap-4 text-danger">
          <AlertCircle size={20} />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="bg-surface-2 border border-line rounded-2xl p-5 space-y-3" role="status" aria-label="Loading activity logs">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-12 bg-surface-3/60 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface-2 border border-line rounded-2xl flex flex-col items-center justify-center py-20 text-ink-subtle">
          <ActivityIcon size={32} className="opacity-25 mb-3" />
          <p className="text-sm">No activity matches your search.</p>
        </div>
      ) : (
        <div className="bg-surface-2 border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface/50 text-xs font-medium text-ink-subtle">
                  <th scope="col" className="px-5 py-3 whitespace-nowrap">When</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Action</th>
                  <th scope="col" className="px-4 py-3">Summary</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">By</th>
                  <th scope="col" className="px-4 py-3 text-right"><span className="sr-only">Details</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelected(item)}
                    className="cursor-pointer hover:bg-surface-3/35 transition-colors"
                  >
                    <td className="px-5 py-3.5 align-top whitespace-nowrap">
                      <p className="text-xs font-medium text-ink">
                        {new Date(item.createdAt).toLocaleString(undefined, {
                          month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                        })}
                      </p>
                      <p className="text-[11px] text-ink-subtle mt-0.5">{formatTimeAgo(item.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${actionColor(item.action)}`}>
                        {humanizeAction(item.action)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="text-sm text-ink">{formatAuditSummary(item)}</p>
                      {item.entityType && (
                        <p className="text-[11px] text-ink-subtle mt-0.5">{formatRoleLabel(item.entityType)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <p className="text-xs font-medium text-ink-soft">
                        {item.actor?.name ? formatPersonName(item.actor.name) : "System"}
                      </p>
                      {item.actor?.email && (
                        <p className="text-[11px] text-ink-subtle">{item.actor.email}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSelected(item); }}
                        aria-label={`View details for ${humanizeAction(item.action)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-3 transition-colors"
                      >
                        Details <ChevronRight size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-2.5 border-t border-line bg-surface/40 text-xs text-ink-subtle">
            Showing {filtered.length} of {items.length} {items.length === 1 ? "entry" : "entries"} · click a row for the full record
          </div>
        </div>
      )}

      {/* Detail drawer */}
      <DetailDrawer item={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
