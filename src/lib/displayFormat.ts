/**
 * Human-readable labels for enums, names and audit-log actions so the UI never
 * shows raw database enums (`DEPARTMENT_HEAD`), CUIDs or raw action codes
 * (`User Password_changed`, `asset.returned`) as primary copy.
 */

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  ASSET_MANAGER: "Asset Manager",
  DEPARTMENT_HEAD: "Department Head",
  EMPLOYEE: "Employee",
};

const ACTION_LABELS: Record<string, string> = {
  "asset.registered": "Registered asset",
  "asset.created": "Registered asset",
  "asset.updated": "Updated asset",
  "asset.deleted": "Deleted asset",
  "asset.allocated": "Allocated asset",
  "asset.returned": "Returned asset",
  "maintenance.raised": "Raised maintenance request",
  "maintenance.created": "Raised maintenance request",
  "maintenance.approved": "Approved maintenance request",
  "maintenance.rejected": "Rejected maintenance request",
  "maintenance.assigned": "Assigned technician",
  "maintenance.resolved": "Resolved maintenance request",
  "booking.created": "Created booking",
  "booking.cancelled": "Cancelled booking",
  "booking.checked_in": "Checked in booking",
  "transfer.requested": "Requested transfer",
  "transfer.approved": "Approved transfer",
  "transfer.rejected": "Rejected transfer",
  "transfer.cancelled": "Cancelled transfer",
  "audit.created": "Created audit cycle",
  "audit.closed": "Closed audit cycle",
  "audit.item_marked": "Marked audit item",
  "department.created": "Created department",
  "department.updated": "Updated department",
  "category.created": "Created category",
  "category.updated": "Updated category",
  "user.created": "Created user account",
  "user.registered": "Registered user account",
  "user.password_changed": "Changed password",
  "user.profile_updated": "Updated profile",
  "user.role_changed": "Changed user role",
  "user.status_changed": "Changed user status",
};

/** True for opaque database identifiers (CUIDs / UUIDs) we should not print. */
export function isOpaqueId(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (/^c[a-z0-9]{20,}$/i.test(value) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
  );
}

function titleWord(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** "BHAVESH SABNANI" → "Bhavesh Sabnani"; mixed-case names are left alone. */
export function formatPersonName(name?: string | null): string {
  if (!name) return "";
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  // Only normalise when the string has letters and no lowercase at all (e.g. seeded ALL CAPS).
  if (/[A-Z]/.test(trimmed) && !/[a-z]/.test(trimmed)) {
    return trimmed
      .split(" ")
      .map((part) =>
        part
          .split("-")
          .map(titleWord)
          .join("-"),
      )
      .join(" ");
  }
  return trimmed;
}

/** `DEPARTMENT_HEAD` → `Department Head`. */
export function formatRoleLabel(role?: string | null): string {
  if (!role) return "";
  const upper = role.trim().toUpperCase();
  if (ROLE_LABELS[upper]) return ROLE_LABELS[upper];
  return role
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.-]+/g, " ")
    .split(/\s+/)
    .map((w) => titleWord(w))
    .join(" ");
}

/** Normalise messy action strings (`User Password_changed`, `asset.returned`). */
function cleanActionKey(action: string): string {
  return action
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s.\-_]+/g, ".")
    .toLowerCase();
}

/** Turn an action code into a short human label (`asset.returned` → `Returned asset`). */
export function humanizeAction(action?: string | null): string {
  if (!action) return "Recorded activity";
  const key = cleanActionKey(action);
  if (ACTION_LABELS[key]) return ACTION_LABELS[key];

  // Audit Copilot / AuditLens decision events (`Audit Copilot_decision_approved`).
  if (/(copilot|auditlens)/.test(key) && key.includes("approved")) {
    return "Approved AuditLens proposal";
  }
  if (/(copilot|auditlens)/.test(key) && key.includes("rejected")) {
    return "Rejected AuditLens proposal";
  }
  if (key.includes("password.changed")) return "Changed password";
  if (/(copilot|auditlens)/.test(key) && key.includes("investigation")) {
    return "Ran AuditLens investigation";
  }

  const words = key.split(".").filter(Boolean);
  if (!words.length) return "Recorded activity";
  const phrase = words.join(" ");
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export interface AuditLikeEntry {
  action?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
}

function metaString(meta: Record<string, unknown> | null | undefined, key: string): string | undefined {
  const v = meta?.[key];
  if (typeof v === "string" && v.trim() && !isOpaqueId(v)) return v.trim();
  return undefined;
}

function metaNumber(meta: Record<string, unknown> | null | undefined, key: string): number | undefined {
  const v = meta?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function humanEnum(value?: string): string | undefined {
  if (!value) return undefined;
  return value
    .replace(/[_.]+/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

function shortDateTime(iso?: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * One-sentence summary of who did what to which asset/resource, built from
 * structured metadata (asset tags, names, counts, dates) — never raw CUIDs.
 */
export function formatAuditSummary(entry: AuditLikeEntry): string {
  const meta = entry.metadata ?? undefined;
  const action = entry.action ?? "";
  const key = cleanActionKey(action);
  const tag = metaString(meta, "assetTag") ?? metaString(meta, "tag");
  const assetName = metaString(meta, "assetName") ?? metaString(meta, "name");
  const assetRef = tag && assetName ? `${assetName} (${tag})` : tag ?? assetName;
  const holder =
    metaString(meta, "holderName") ??
    metaString(meta, "assigneeName") ??
    metaString(meta, "recipientName") ??
    metaString(meta, "userName") ??
    metaString(meta, "employeeName");
  const targetUser = metaString(meta, "toUserName") ?? metaString(meta, "requestedByName");

  if (key === "asset.registered" || key === "asset.created") {
    return assetRef ? `Registered ${assetRef}` : "Registered a new asset";
  }
  if (key === "asset.allocated") {
    const base = assetRef ? `Allocated ${assetRef}` : "Allocated an asset";
    return holder ? `${base} to ${formatPersonName(holder)}` : base;
  }
  if (key === "asset.returned") {
    const cond = humanEnum(metaString(meta, "conditionOnReturn") ?? metaString(meta, "condition"));
    const base = assetRef ? `Returned ${assetRef}` : "Returned an asset";
    return cond ? `${base} · condition ${cond}` : base;
  }
  if (key.startsWith("maintenance")) {
    const priority = humanEnum(metaString(meta, "priority"));
    const tech = metaString(meta, "technicianName");
    if (key.includes("raised") || key.includes("created")) {
      const base = assetRef ? `Maintenance request for ${assetRef}` : "Raised a maintenance request";
      return priority ? `${base} (${priority} priority)` : base;
    }
    if (key.includes("assigned") && tech) {
      const base = assetRef ? `for ${assetRef}` : "request";
      return `Assigned ${tech} ${base}`;
    }
  }
  if (key.startsWith("booking")) {
    const start = shortDateTime(metaString(meta, "startTime"));
    const end = shortDateTime(metaString(meta, "endTime"));
    const resource = assetRef ?? metaString(meta, "resourceName");
    const base = resource ? `Booking for ${resource}` : "Booking";
    if (key.includes("created")) {
      return start ? `${base} · ${start}${end ? ` – ${end}` : ""}` : base;
    }
  }
  if (key.startsWith("transfer")) {
    const base = assetRef ? `Transfer of ${assetRef}` : "Transfer request";
    if (key.includes("requested") && targetUser) return `${base} to ${formatPersonName(targetUser)}`;
    return base;
  }
  if (key === "audit.created") {
    const name = metaString(meta, "name");
    const count = metaNumber(meta, "itemCount");
    const countText = count !== undefined ? ` (${count} item${count === 1 ? "" : "s"})` : "";
    return name ? `Audit cycle "${name}"${countText}` : `Created an audit cycle${countText}`;
  }
  if (key === "audit.item_marked") {
    const result = humanEnum(metaString(meta, "result"));
    return result ? `Marked audit item as ${result}` : "Updated an audit item result";
  }
  if (key.startsWith("department.") || key.startsWith("category.")) {
    const name = metaString(meta, "name");
    const kind = key.startsWith("department") ? "department" : "category";
    return name ? `${humanizeAction(action)}: ${name}` : `${humanizeAction(action)} ${kind}`;
  }
  if (key.includes("password.changed")) {
    return "Account password updated";
  }

  // Generic fallback: clean action + asset tag/name if present, without CUIDs.
  const label = humanizeAction(action);
  if (assetRef) return `${label} · ${assetRef}`;
  if (assetName) return `${label} · ${assetName}`;
  return label;
}

export function formatTimeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
