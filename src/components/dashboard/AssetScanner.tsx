import { useEffect, useId, useRef, useState } from "react";
import { Camera, Loader2, Search, Square } from "lucide-react";
import type { Html5Qrcode } from "html5-qrcode";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readAssetTag } from "@/lib/qr";

export default function AssetScanner({
  onTag,
}: {
  onTag: (tag: string) => void;
}) {
  const id = `qr-${useId().replace(/:/g, "")}`;
  const camera = useRef<Html5Qrcode>();
  const mounted = useRef(true);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const onTagRef = useRef(onTag);
  useEffect(() => {
    onTagRef.current = onTag;
  }, [onTag]);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (camera.current?.isScanning)
        void camera.current.stop().catch(() => undefined);
    };
  }, []);
  const resolve = (text: string) => {
    try {
      const tag = readAssetTag(text);
      setValue(tag);
      setError("");
      onTagRef.current(tag);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const stop = async () => {
    if (camera.current?.isScanning) await camera.current.stop();
    if (mounted.current) setRunning(false);
  };
  const start = async () => {
    setError("");
    setRunning(true);
    setStarting(true);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (!mounted.current) return;
      camera.current = new Html5Qrcode(id);
      await camera.current.start(
        { facingMode: "environment" },
        { fps: 5, qrbox: 220 },
        (text) => {
          resolve(text);
          void stop();
        },
        () => undefined,
      );
      if (mounted.current) setStarting(false);
      if (!mounted.current && camera.current.isScanning)
        await camera.current.stop();
    } catch {
      if (mounted.current) {
        setError(
          "Camera unavailable or permission denied. Enter the asset tag instead.",
        );
        setRunning(false);
        setStarting(false);
      }
    }
  };
  return (
    <section
      className="space-y-3 rounded-xl border border-line bg-surface-2 p-4"
      aria-label="Asset scanner"
    >
      <div>
        <h3 className="text-sm font-semibold text-ink">Scan or look up an asset</h3>
        <p className="mt-0.5 text-xs text-ink-muted">
          Enter the asset tag or use the camera to scan a QR label.
        </p>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          resolve(value);
        }}
      >
        <label className="flex-1 text-xs font-medium text-ink-soft">
          Asset tag
          <Input
            aria-label="Asset tag"
            className="mt-1 h-10 w-full bg-surface"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="AF-0001"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-10 bg-info text-white hover:bg-info/90">
            <Search size={14} aria-hidden="true" />
            Look up tag
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 border-line bg-surface"
            disabled={starting}
            onClick={() => {
              void (running ? stop() : start());
            }}
          >
            {starting ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : running ? (
              <Square size={14} aria-hidden="true" />
            ) : (
              <Camera size={14} aria-hidden="true" />
            )}
            {running ? "Stop camera" : "Scan with camera"}
          </Button>
        </div>
      </form>
      <div
        id={id}
        className={
          running
            ? "mx-auto w-full max-w-sm overflow-hidden rounded-xl border border-line bg-black"
            : "hidden"
        }
      />
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          {error}
        </p>
      )}
    </section>
  );
}
