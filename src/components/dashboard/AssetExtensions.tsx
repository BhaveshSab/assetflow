import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, QrCode } from "lucide-react";

import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import AssetAttachments from "./AssetAttachments";

export default function AssetExtensions({
  asset,
  onClose,
}: {
  asset: { id: string; name: string; assetTag: string };
  onClose: () => void;
}) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(`assetflow:${asset.assetTag}`, {
      width: 256,
      margin: 2,
    }).then((url) => {
      if (active) setQr(url);
    });
    return () => {
      active = false;
    };
  }, [asset.assetTag]);

  return (
    <Dialog
      open
      onClose={onClose}
      title="Files and QR label"
      description={`${asset.name} · ${asset.assetTag}`}
      panelClassName="max-w-4xl"
    >
      <div className="space-y-5 p-5">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Framed QR label */}
          <section
            aria-label="Asset QR code"
            className="flex flex-col items-center justify-between gap-4 rounded-xl border border-line bg-surface p-5 text-center"
          >
            <div className="flex w-full items-center gap-2 text-left">
              <QrCode size={16} className="text-ink-muted" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink">QR label</h3>
            </div>
            {qr && (
              <>
                <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
                  <img
                    src={qr}
                    alt={`QR label ${asset.assetTag}`}
                    width={180}
                    height={180}
                    className="block h-[180px] w-[180px]"
                  />
                </div>
                <div>
                  <p className="font-mono text-sm font-semibold text-ink">{asset.assetTag}</p>
                  <p className="mt-0.5 text-xs text-ink-subtle">Scan with any device camera to look up</p>
                </div>
                <Button asChild variant="outline" className="w-full rounded-xl border-line bg-canvas">
                  <a href={qr} download={`${asset.assetTag}.png`}>
                    <Download size={15} />
                    Download QR label
                  </a>
                </Button>
              </>
            )}
          </section>

          {/* Private attachments */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <AssetAttachments assetId={asset.id} />
          </section>
        </div>

        <div className="flex justify-end border-t border-line pt-4">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-line bg-surface"
            onClick={onClose}
            aria-label="Close asset files"
          >
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
