import { useEffect, useState } from "react";
import { ChevronRight, ClipboardCheck } from "lucide-react";
import { apiGet } from "@/lib/api";
import AuditCycleModal from "./AuditCycleModal";

interface AssignedCycle {
  id: string;
  name: string;
}

/** Employees see only assigned open cycles, never the global manager directory. */
export default function AssignedAudits() {
  const [cycles, setCycles] = useState<AssignedCycle[]>([]);
  const [selected, setSelected] = useState<AssignedCycle>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void apiGet<AssignedCycle[]>("/audits/assigned")
      .then((data) => {
        if (active) setCycles(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="space-y-4" aria-label="Assigned open audits">
      <div>
        <div className="flex items-center gap-2">
          <ClipboardCheck size={16} className="text-info" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">Assigned open audits</h2>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Audit cycles assigned to you that are still open.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
      {!cycles.length && !error && (
        <p className="rounded-xl border border-line/60 bg-canvas px-4 py-6 text-center text-xs text-ink-subtle">
          No open audits are assigned to you.
        </p>
      )}
      <ul className="space-y-2">
        {cycles.map((cycle) => (
          <li key={cycle.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-left text-xs font-medium text-ink transition-colors hover:border-info/40 hover:bg-surface-3/40"
              onClick={() => setSelected(cycle)}
            >
              <span className="truncate">{cycle.name}</span>
              <ChevronRight size={14} className="shrink-0 text-ink-subtle" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {selected && (
        <AuditCycleModal
          cycleId={selected.id}
          title={selected.name}
          mode="items"
          onClose={() => setSelected(undefined)}
        />
      )}
    </section>
  );
}
