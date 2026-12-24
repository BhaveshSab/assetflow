import { Navigate } from "react-router-dom";
import { getSession } from "@/lib/auth";
import StandaloneShell from "@/components/dashboard/StandaloneShell";
import AssetLookup from "@/components/dashboard/AssetLookup";

export default function ScanPage() {
  if (!getSession()) return <Navigate to="/signin?next=%2Fscan" replace />;
  return (
    <StandaloneShell
      title="Scan & Lookup"
      subtitle="Look up an asset tag, scan a QR label or open assigned audits"
    >
      <div className="mx-auto w-full max-w-6xl">
        <AssetLookup />
      </div>
    </StandaloneShell>
  );
}
