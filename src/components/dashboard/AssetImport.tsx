import { useCallback, useEffect, useState } from "react";
import { AlertCircle, FileSpreadsheet, RefreshCw, UploadCloud } from "lucide-react";

import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { apiGet, apiSend } from "@/lib/api";
import { formatRoleLabel } from "@/lib/displayFormat";

interface Job {
  id: string;
  status: string;
  total: number;
  imported: number;
  lastError: string | null;
}
interface Preview {
  id: string | null;
  status: string;
  total: number;
  errors: { row: number; field: string; message: string }[];
  preview: { name: string; categoryId: string }[];
}

export default function AssetImport({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [csv, setCsv] = useState(
    "name,categoryId,serialNumber,location,condition,isBookable\n",
  );
  const [fileName, setFileName] = useState<string>("");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>(
    [],
  );
  useEffect(() => {
    let active = true;
    void apiGet<{ items: { id: string; name: string }[] }>(
      "/org/categories?status=ACTIVE&pageSize=200",
    )
      .then((data) => {
        if (active) setCategories(data.items ?? []);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await apiGet<Job[] | { items?: Job[] }>("/asset-imports");
    setJobs(Array.isArray(res) ? res : (res?.items ?? []));
  }, []);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        await load();
      } catch (e) {
        if (!stopped) setError((e as Error).message);
      }
      if (!stopped)
        timer = setTimeout(() => {
          void poll();
        }, 5000);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [load]);
  const validate = async () => {
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      setPreview(
        await apiSend<Preview>("/asset-imports/preview", "POST", { csv }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const transition = async (id: string, action: string) => {
    setBusy(true);
    setError("");
    try {
      await apiSend(`/asset-imports/${id}/${action}`, "POST");
      if (action === "confirm") setPreview(undefined);
      await load();
      onImported();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const categoryName = (id: string) =>
    categories.find((c) => c.id === id)?.name ?? "Selected category";

  return (
    <Dialog
      open
      onClose={onClose}
      title="Bulk asset import"
      description="Upload or paste a CSV, validate the batch, then confirm. Each import is all-or-nothing (max 200 rows / 60 KB)."
      panelClassName="max-w-3xl"
    >
      <section className="space-y-5 p-5 text-sm text-ink">
        {/* Source CSV */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-5 text-center transition-colors hover:border-info/50 hover:bg-surface-3/40">
            <UploadCloud size={22} className="text-info" aria-hidden="true" />
            <span className="text-sm font-medium text-ink">
              {fileName || "Choose a CSV file"}
            </span>
            <span className="text-xs text-ink-subtle">Maximum 60 KB, 200 rows</span>
            <input
              aria-label="CSV file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 60000) {
                  setError("CSV exceeds 60,000 bytes");
                  return;
                }
                setFileName(f.name);
                void f.text().then((text) => {
                  setCsv(text);
                  setPreview(undefined);
                });
              }}
            />
          </label>

          <details className="rounded-xl border border-line bg-canvas px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-ink-soft">
              Category IDs reference
            </summary>
            <p className="mt-1 text-xs text-ink-subtle">
              Active category IDs for the <code className="font-mono">categoryId</code> column. Click to copy.
            </p>
            <ul className="mt-3 max-h-36 space-y-2 overflow-y-auto pr-1">
              {categories.map((c) => (
                <li key={c.id}>
                  <label className="block text-xs text-ink-muted">
                    {c.name}
                    <input
                      className="mt-1 block w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink focus:border-info focus:outline-none"
                      aria-label={`${c.name} category ID`}
                      readOnly
                      value={c.id}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                </li>
              ))}
            </ul>
          </details>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-muted">CSV contents</span>
          <textarea
            aria-label="CSV contents"
            className="block w-full rounded-xl border border-line bg-canvas p-3 font-mono text-xs leading-relaxed text-ink focus:border-info focus:outline-none focus:ring-1 focus:ring-info/40"
            rows={6}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setPreview(undefined);
            }}
          />
        </label>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            disabled={busy}
            className="rounded-xl bg-info text-white hover:bg-info/90"
            onClick={() => {
              void validate();
            }}
          >
            <FileSpreadsheet size={15} />
            Validate and preview
          </Button>
          <span className="text-xs text-ink-subtle">
            Nothing is written to inventory until you confirm a valid preview.
          </span>
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            {error}
          </p>
        )}

        {preview && (
          <section
            aria-label="Import preview"
            className="space-y-3 rounded-xl border border-line bg-canvas p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">
                Preview: {preview.total} {preview.total === 1 ? "row" : "rows"}
              </p>
              <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                {formatRoleLabel(preview.status)}
              </span>
            </div>
            {preview.errors.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-danger/10 p-3 text-xs text-danger">
                {preview.errors.map((e, i) => (
                  <li key={i}>
                    Row {e.row}, {e.field}: {e.message}
                  </li>
                ))}
              </ul>
            )}
            {preview.preview.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface text-xs">
                {preview.preview.map((r, i) => (
                  <li key={i} className="flex items-center justify-between px-3 py-2">
                    <span className="font-medium text-ink">{r.name}</span>
                    <span className="text-ink-subtle">{categoryName(r.categoryId)}</span>
                  </li>
                ))}
              </ul>
            )}
            {preview.id && !preview.errors.length && (
              <Button
                type="button"
                disabled={busy}
                className="rounded-xl bg-info text-white hover:bg-info/90"
                onClick={() => {
                  void transition(preview.id!, "confirm");
                }}
              >
                Confirm import of {preview.total} assets
              </Button>
            )}
          </section>
        )}

        {/* Recent import jobs */}
        <div className="border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Recent imports</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg border-line bg-canvas"
              onClick={() => {
                onImported();
                void load().catch((e) => setError((e as Error).message));
              }}
            >
              <RefreshCw size={13} />
              Refresh assets and status
            </Button>
          </div>
          {jobs.length === 0 ? (
            <p className="mt-3 text-xs text-ink-subtle">No import batches yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-canvas">
              {jobs.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      <span className="mr-2 rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        {formatRoleLabel(job.status)}
                      </span>
                      {job.imported}/{job.total} imported
                    </p>
                    {job.lastError && (
                      <p className="mt-1 text-danger">{job.lastError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {job.status === "FAILED" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        className="h-7 rounded-lg border-line bg-surface text-xs"
                        onClick={() => {
                          void transition(job.id, "retry");
                        }}
                      >
                        Retry
                      </Button>
                    )}
                    {["DRAFT", "PENDING", "QUEUED"].includes(job.status) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        className="h-7 rounded-lg border-line bg-surface text-xs"
                        onClick={() => {
                          void transition(job.id, "cancel");
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </Dialog>
  );
}
