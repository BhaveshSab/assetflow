import { useState } from "react";
import { Loader2, MapPin, PackageSearch, ScanLine } from "lucide-react";
import { apiGet } from "@/lib/api";
import { formatRoleLabel } from "@/lib/displayFormat";
import AssignedAudits from "./AssignedAudits";
import AssetScanner from "./AssetScanner";
import AssetAttachments from "./AssetAttachments";

interface Asset {
  id: string;
  name: string;
  assetTag: string;
  status: string;
  location: string | null;
}

export default function AssetLookup() {
  const [asset, setAsset] = useState<Asset>();
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);

  const lookup = async (tag: string) => {
    setError("");
    setAsset(undefined);
    setSearching(true);
    try {
      setAsset(
        await apiGet<Asset>(
          `/assets/lookup/by-tag?tag=${encodeURIComponent(tag)}`,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-5 items-start">
      <div className="space-y-5 xl:col-span-3">
        <AssetScanner
          onTag={(tag) => {
            void lookup(tag);
          }}
        />

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {error}
          </p>
        )}

        {searching && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-line bg-surface p-10 text-sm text-ink-muted" role="status">
            <Loader2 size={16} className="animate-spin text-info" /> Looking up asset…
          </div>
        )}

        {!searching && !asset && !error && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/50 px-6 py-16 text-center">
            <ScanLine size={32} className="mb-3 text-ink-subtle" aria-hidden="true" />
            <p className="text-sm font-medium text-ink">No asset selected yet</p>
            <p className="mt-1 max-w-md text-xs text-ink-subtle">
              Enter an asset tag such as AF-0001 above or scan its QR label to see custody status, location, files and audits.
            </p>
          </div>
        )}

        {asset && !searching && (
          <article className="space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono text-ink-subtle">
                  <PackageSearch size={14} className="text-info" />
                  {asset.assetTag}
                </div>
                <h2 className="mt-1 text-lg font-bold text-ink">{asset.name}</h2>
                <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                  <MapPin size={12} /> {asset.location || "No location recorded"}
                </p>
              </div>
              <span className="inline-flex items-center rounded-full border border-info/20 bg-info/10 px-3 py-1 text-xs font-semibold text-info">
                {formatRoleLabel(asset.status)}
              </span>
            </div>

            <div className="border-t border-line pt-5">
              <AssetAttachments key={asset.id} assetId={asset.id} />
            </div>
          </article>
        )}
      </div>

      <aside className="rounded-2xl border border-line bg-surface p-5 xl:col-span-2">
        <AssignedAudits />
      </aside>
    </div>
  );
}
