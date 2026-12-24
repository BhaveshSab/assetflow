import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { auditLensRequest, type AuditLensFinding } from "@/lib/auditLens";

const STATE_STYLES: Record<string, string> = {
  AWAITING_REVIEW: "bg-info/10 text-info border-info/30",
  APPLYING: "bg-warning/10 text-warning border-warning/30",
  APPLIED: "bg-success/10 text-success border-success/30",
  REJECTED: "bg-danger/10 text-danger border-danger/30",
  REFUSED: "bg-warning/10 text-warning border-warning/30",
};

const RESULT_STYLES: Record<string, string> = {
  VERIFIED: "bg-success/10 text-success border-success/30",
  MISSING: "bg-danger/10 text-danger border-danger/30",
  DAMAGED: "bg-warning/10 text-warning border-warning/30",
};

const RESULT_ICON: Record<string, typeof CheckCircle2> = {
  VERIFIED: CheckCircle2,
  MISSING: AlertTriangle,
  DAMAGED: AlertTriangle,
};

function pill(state: string, styles: Record<string, string>) {
  return styles[state] ?? "bg-surface-3 text-ink-muted border-line";
}

/** Opt-in investigation and explicit human review; never runs on page load. */
export default function AuditLensPanel({
  cycleId,
  itemId,
  onApplied,
}: {
  cycleId: string;
  itemId: string;
  onApplied: () => void;
}) {
  const [finding, setFinding] = useState<AuditLensFinding | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "AuditLens failed.");
    } finally {
      setBusy(false);
    }
  }
  async function investigate() {
    const row = await auditLensRequest<AuditLensFinding>("/api/investigations", {
      cycle_id: cycleId,
      item_id: itemId,
      question:
        "Investigate this recorded audit result using custody, transfer, maintenance, disposal and human-review policies. Do not infer physical presence from system status.",
    });
    setFinding(row);
    setNote("");
  }
  async function review(action: "approve" | "reject") {
    if (!finding) return;
    const row = await auditLensRequest<AuditLensFinding>(
      `/api/findings/${finding.id}/review`,
      { action, note },
    );
    setFinding(row);
    if (row.state === "APPLIED") onApplied();
  }
  const f = finding?.payload.finding;
  const ResultIcon = f?.result ? RESULT_ICON[f.result] : undefined;
  return (
    <section
      aria-label="AuditLens"
      className="mt-3 space-y-3 rounded-xl border border-line bg-surface-2 p-4 text-xs text-ink"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Sparkles size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">AuditLens</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            Proposes findings from scoped evidence and policy. A reviewer must
            verify the sources and approve or reject before anything is applied.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void perform(investigate)}
        >
          {busy ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles size={14} aria-hidden="true" />
          )}
          {busy ? "Working…" : "Investigate with AuditLens"}
        </Button>
        <span className="text-[11px] text-ink-subtle">
          Sends scoped evidence to the configured LLM provider.
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {finding && f && (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pill(finding.state, STATE_STYLES)}`}
            >
              {finding.state.replace(/_/g, " ")}
            </span>
            <span className="rounded-full border border-line bg-surface-3 px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
              {finding.payload.mode}
            </span>
            <span className="ml-auto text-[11px] font-medium text-ink-soft">
              {f.category.replace(/_/g, " ")}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-ink">{f.cause}</p>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-canvas px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                Proposed mark
              </p>
              {f.result ? (
                <span
                  className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pill(f.result, RESULT_STYLES)}`}
                >
                  {ResultIcon && (
                    <ResultIcon size={11} aria-hidden="true" />
                  )}
                  {f.result}
                </span>
              ) : (
                <p className="mt-1 text-[11px] font-semibold text-warning">
                  None — refused
                </p>
              )}
            </div>
            <div className="rounded-lg border border-line bg-canvas px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                Self-reported confidence
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">
                {Math.round(f.confidence * 100)}%
                <span className="ml-1 text-[10px] font-normal text-ink-subtle">
                  not calibrated accuracy
                </span>
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-ink-soft">
            <span className="font-semibold text-ink">Next action: </span>
            {f.recommended_action}
          </p>

          {finding.payload.evidence.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                Evidence ({finding.payload.evidence.length})
              </p>
              {finding.payload.evidence.map((e) => (
                <details
                  key={e.id}
                  className="rounded-lg border border-line bg-canvas px-3 py-2"
                >
                  <summary className="cursor-pointer text-[11px] font-medium text-ink-soft">
                    {e.id}: {e.tool}
                  </summary>
                  <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-surface-2 p-2 text-[10px] text-ink-muted">
                    {JSON.stringify(e.data, null, 2)}
                  </pre>
                </details>
              ))}
            </div>
          )}

          {f.policy_refs.length > 0 && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                <Scale size={12} aria-hidden="true" /> Policy references
              </p>
              {f.policy_refs.map((r, i) => (
                <blockquote
                  key={i}
                  className="rounded-r-lg border-l-2 border-info bg-info/5 px-3 py-2 text-[11px] leading-relaxed text-ink-soft"
                >
                  <strong className="text-ink">{r.clause_id}</strong> — {r.quote}
                </blockquote>
              ))}
            </div>
          )}

          <p className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            Check source relevance and physical observations. Valid citations do
            not prove the conclusion. The bundled corpus is authored
            demonstration policy.
          </p>

          <label className="block text-[11px] font-medium text-ink-soft">
            Human review note
            <textarea
              aria-label="Human review note"
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Explain why you approve or reject this proposal."
              className="mt-1 block min-h-20 w-full rounded-md border border-input bg-canvas p-2 text-sm text-ink placeholder:text-ink-subtle"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={
                busy ||
                !note.trim() ||
                f.refused ||
                !["AWAITING_REVIEW", "APPLYING"].includes(finding.state)
              }
              onClick={() => void perform(() => review("approve"))}
            >
              {finding.state === "APPLYING"
                ? "Retry same approval"
                : "Approve and apply"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                busy || !note.trim() || finding.state !== "AWAITING_REVIEW"
              }
              onClick={() => void perform(() => review("reject"))}
            >
              Reject proposal
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
