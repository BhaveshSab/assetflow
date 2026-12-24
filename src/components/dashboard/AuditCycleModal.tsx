/**
 * The audit-cycle detail panel.
 *
 * It exists because three buttons on the audit cards used to do nothing at
 * all — "Continue Audit", "Close Cycle" and "View Discrepancy Report" were
 * <button> elements with no handler. This is what "Continue Audit" and "View
 * Discrepancy Report" open:
 *
 *   mode "items"          → every item of the cycle, each markable
 *                           VERIFIED / MISSING / DAMAGED (PATCH …/items/:id)
 *   mode "discrepancies"  → only the MISSING / DAMAGED ones, read-only
 *
 * The list is the server's, not a local copy: every mark is written through
 * the API and the list is re-read afterwards, so closing the panel and opening
 * it again shows what the database actually holds.
 */
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";

import AssetScanner from "./AssetScanner";
import AuditLensPanel from "./AuditLensPanel";
import { getSession } from "@/lib/session";
import { apiGet, apiSend } from "@/lib/api";
import { errorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type AuditResult = "PENDING" | "VERIFIED" | "MISSING" | "DAMAGED";

export interface AuditItemRow {
  id: string;
  result: AuditResult;
  notes?: string | null;
  asset?: {
    id: string;
    name?: string | null;
    assetTag?: string | null;
    serialNumber?: string | null;
    location?: string | null;
  } | null;
  auditedBy?: { name?: string | null } | null;
}

export interface AuditCycleModalProps {
  cycleId: string;
  title: string;
  /** Which list to show. */
  mode: "items" | "discrepancies";
  /** Marks are only offered while the cycle is open. */
  readOnly?: boolean;
  onClose: () => void;
  /** Called after a mark was written, so the parent can refresh its counts. */
  onChanged?: () => void;
}

const RESULT_STYLES: Record<AuditResult, string> = {
  PENDING: "bg-ink-subtle/10 text-ink-muted border-line-strong/20",
  VERIFIED: "bg-success/10 text-success border-success/20",
  MISSING: "bg-danger/10 text-danger border-danger/20",
  DAMAGED: "bg-warning/10 text-warning border-warning/20",
};

const MARKS: AuditResult[] = ["VERIFIED", "MISSING", "DAMAGED"];

export default function AuditCycleModal({
  cycleId,
  title,
  mode,
  readOnly = false,
  onClose,
  onChanged,
}: AuditCycleModalProps) {
  const [items, setItems] = useState<AuditItemRow[]>([]);
  const [scanned, setScanned] = useState<AuditItemRow>();
  const scan = async (tag: string) => {
    setScanned(undefined);
    setError(null);
    try {
      setScanned(
        await apiSend<AuditItemRow>(`/audits/${cycleId}/scan`, "POST", { tag }),
      );
    } catch (e) {
      setError(errorMessage(e, "Scan failed"));
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyItem, setBusyItem] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const path =
        mode === "discrepancies"
          ? `/audits/${cycleId}/discrepancies`
          : `/audits/${cycleId}/items`;
      const data = await apiGet<{ items: AuditItemRow[] }>(path);
      setItems(data.items ?? []);
    } catch (err) {
      setError(errorMessage(err, "Could not load this audit cycle."));
    } finally {
      setLoading(false);
    }
  }, [cycleId, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const mark = async (itemId: string, result: AuditResult) => {
    setBusyItem(itemId);
    setError(null);
    try {
      await apiSend(`/audits/${cycleId}/items/${itemId}`, "PATCH", { result });
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Could not save that mark."));
    } finally {
      setBusyItem(null);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-cycle-title"
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2
                id="audit-cycle-title"
                className="text-sm font-semibold text-ink"
              >
                {mode === "discrepancies"
                  ? "Discrepancy report"
                  : "Audit items"}
              </h2>
              <p className="mt-0.5 text-xs text-ink-subtle">{title}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {!readOnly && mode === "items" && (
              <section className="mb-5 space-y-3">
                <AssetScanner
                  onTag={(tag) => {
                    void scan(tag);
                  }}
                />
                {scanned && (
                  <div className="space-y-2 rounded-xl border border-line bg-surface p-4">
                    <p className="text-sm font-medium text-ink">
                      {scanned.asset?.name} · {scanned.asset?.assetTag}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Confirm the physical finding:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {MARKS.map((result) => (
                        <button
                          key={result}
                          type="button"
                          className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-3 ${RESULT_STYLES[result]}`}
                          onClick={() => {
                            void mark(scanned.id, result).then(() =>
                              setScanned(undefined),
                            );
                          }}
                        >
                          {result === "VERIFIED" && (
                            <CheckCircle2 size={12} aria-hidden="true" />
                          )}
                          {result !== "VERIFIED" && (
                            <AlertTriangle size={12} aria-hidden="true" />
                          )}
                          {result}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {loading && (
              <p
                className="flex items-center gap-2 text-sm text-ink-muted"
                role="status"
              >
                <Loader2 size={14} className="animate-spin" /> Loading…
              </p>
            )}

            {error && !loading && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger"
              >
                <AlertCircle size={14} /> {error}
              </p>
            )}

            {!loading && !error && items.length === 0 && (
              <p className="text-sm text-ink-muted">
                {mode === "discrepancies"
                  ? "Nothing is missing or damaged in this cycle."
                  : "This cycle has no items yet."}
              </p>
            )}

            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-line bg-canvas px-4 py-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">
                      {item.asset?.name ?? "Unknown asset"}
                    </span>
                    {item.asset?.assetTag && (
                      <span className="font-mono text-[11px] text-ink-subtle">
                        {item.asset.assetTag}
                      </span>
                    )}
                    <span
                      className={`ml-auto rounded-full border px-2 py-0.5 text-[10px] font-semibold ${RESULT_STYLES[item.result]}`}
                    >
                      {item.result}
                    </span>
                  </div>

                  {item.asset?.location && (
                    <p className="mt-1 text-[11px] text-ink-subtle">
                      {item.asset.location}
                    </p>
                  )}

                  {!readOnly && import.meta.env.VITE_COPILOT_ENABLED === "true" &&
                    ["ADMIN", "ASSET_MANAGER"].includes(getSession()?.user.role ?? "") && (
                      <AuditLensPanel cycleId={cycleId} itemId={item.id} onApplied={() => { void load(); onChanged?.(); }} />
                    )}
                  {!readOnly && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {MARKS.map((result) => (
                        <button
                          key={result}
                          type="button"
                          disabled={
                            busyItem === item.id || item.result === result
                          }
                          onClick={() => void mark(item.id, result)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            item.result === result
                              ? RESULT_STYLES[result]
                              : "border-line bg-surface text-ink-soft hover:bg-surface-3"
                          }`}
                        >
                          {result === "VERIFIED" && <CheckCircle2 size={11} />}
                          {result === "MISSING" && <AlertTriangle size={11} />}
                          {result === "DAMAGED" && <AlertTriangle size={11} />}
                          {busyItem === item.id ? "Saving…" : result}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-line bg-surface-2/60 px-6 py-4">
            <p className="text-xs font-medium text-ink-muted">
              {items.length} {items.length === 1 ? "item" : "items"} in this view
            </p>
            <Button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl bg-info px-6 text-sm font-semibold text-white hover:bg-info/90"
            >
              Done
            </Button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
