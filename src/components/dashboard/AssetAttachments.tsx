import { useCallback, useEffect, useState } from "react";
import { Download, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { apiGet, apiSend } from "@/lib/api";
import { getSession } from "@/lib/auth";

interface Attachment {
  id: string;
  filename: string;
  size: number;
}

export default function AssetAttachments({ assetId }: { assetId: string }) {
  const [items, setItems] = useState<Attachment[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const manager = ["ADMIN", "ASSET_MANAGER"].includes(
    getSession()?.user.role ?? "",
  );
  const path = `/assets/${encodeURIComponent(assetId)}/attachments`;
  const load = useCallback(async () => {
    const res = await apiGet<Attachment[] | { items?: Attachment[] }>(path);
    setItems(Array.isArray(res) ? res : (res?.items ?? []));
  }, [path]);
  useEffect(() => {
    void load().catch((e) => setError((e as Error).message));
  }, [load]);
  const upload = async (file: File) => {
    setBusy(true);
    setError("");
    try {
      if (!file.size || file.size > 5 * 1024 * 1024)
        throw new Error("Choose a file between 1 byte and 5 MiB.");
      const bytes = await file.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const checksum = btoa(String.fromCharCode(...hash));
      const signed = await apiSend<{
        id: string;
        uploadUrl: string;
        headers: Record<string, string>;
      }>(path, "POST", {
        filename: file.name,
        contentType: file.type,
        size: file.size,
        checksum,
      });
      const response = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: signed.headers,
        body: file,
        credentials: "omit",
      });
      if (!response.ok)
        throw new Error(
          "S3 upload failed. Check the bucket CORS policy and upload configuration.",
        );
      await apiSend(`${path}/${signed.id}/complete`, "POST");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const download = async (id: string) => {
    try {
      const result = await apiSend<{ url: string }>(
        `${path}/${id}/download`,
        "POST",
      );
      window.location.assign(result.url);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = async (id: string) => {
    if (!window.confirm("Remove this attachment?")) return;
    try {
      await apiSend(`${path}/${id}`, "DELETE");
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="flex h-full flex-col space-y-4" aria-label="Private attachments">
      <div>
        <div className="flex items-center gap-2">
          <Paperclip size={15} className="text-ink-muted" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">Attachments</h3>
          <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
            {items.length}
          </span>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Private files linked to this asset. Downloads expire after 60 seconds.
        </p>
      </div>

      {manager && (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-4 text-center transition-colors hover:border-info/50 hover:bg-surface-3/40">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Upload size={14} className="text-info" aria-hidden="true" />
            Upload a file
          </span>
          <span className="text-[11px] text-ink-subtle">PDF, PNG, JPG or text · up to 5 MB</span>
          <input
            aria-label="Upload private attachment"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.txt"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
              e.target.value = "";
            }}
          />
        </label>
      )}

      {busy && (
        <p role="status" className="flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 size={13} className="animate-spin text-info" /> Uploading and verifying…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}

      {!items.length ? (
        <p className="flex-1 rounded-xl border border-line/60 bg-canvas/60 px-3 py-6 text-center text-xs text-ink-subtle">
          No attachments uploaded yet.
        </p>
      ) : (
        <ul className="flex-1 space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText size={15} className="shrink-0 text-ink-subtle" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-ink" title={item.filename}>
                    {item.filename}
                  </p>
                  <p className="text-[10px] text-ink-subtle">{Math.ceil(item.size / 1024)} KB</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 rounded-lg border-line bg-surface px-2.5 text-xs"
                  onClick={() => {
                    void download(item.id);
                  }}
                  aria-label={`Download ${item.filename}`}
                >
                  <Download size={12} />
                </Button>
                {manager && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 rounded-lg px-2 text-danger hover:bg-danger/10 hover:text-danger"
                    onClick={() => {
                      void remove(item.id);
                    }}
                    aria-label={`Remove ${item.filename}`}
                  >
                    <Trash2 size={12} />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
