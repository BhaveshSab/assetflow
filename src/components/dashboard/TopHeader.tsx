import { ChevronRight, ScanLine } from "lucide-react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import NotificationBell from "@/components/dashboard/NotificationBell";
import ThemeToggle from "@/components/ui/theme-toggle";

export interface TopHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  onMobileMenuToggle?: () => void;
  /** Display name of the signed-in user (used for the avatar initials). */
  userName?: string;
  /** The user's picture, when they have set one. */
  avatarUrl?: string;
  /** Current page title shown in the header breadcrumb. */
  title?: string;
  /** Optional subtitle under the page title. */
  subtitle?: string;
}

/** Initials for the avatar fallback — "Ada Lovelace" → "AL". */
export function initialsOf(name?: string): string {
  if (!name) return "?";
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?"
  );
}

export default function TopHeader({
  className,
  userName,
  avatarUrl,
  title,
  subtitle,
}: TopHeaderProps) {
  return (
    <motion.header
      initial={false}
      className={cn(
        "flex h-16 shrink-0 items-center justify-between border-b border-line bg-canvas px-4 sm:px-6",
        className
      )}
    >
      {/* ── Left: breadcrumb + page title (offset for the fixed mobile menu button) ── */}
      <div className="min-w-0 pl-12 lg:pl-0">
        {title ? (
          <>
            <div className="flex items-center gap-1.5 text-[11px] text-ink-subtle">
              <span>AssetFlow</span>
              <ChevronRight size={11} aria-hidden="true" />
              <span className="font-medium text-ink-muted">Workspace</span>
            </div>
            <p className="truncate text-sm font-semibold text-ink">{title}</p>
            {subtitle && (
              <p className="hidden truncate text-[11px] text-ink-subtle xl:block">{subtitle}</p>
            )}
          </>
        ) : null}
      </div>

      {/* ── Right: actions ─────────────────────────────────────── */}
      <div className="flex items-center gap-2 sm:gap-3">
        <Link
          to="/scan"
          title="Scan or look up an asset"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <ScanLine size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Scan</span>
        </Link>

        <ThemeToggle />

        <NotificationBell />

        <motion.span whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
          <Link
            to="/profile"
            aria-label={
              userName ? `Your profile (${userName})` : "Your profile"
            }
            title={userName ? `${userName} — your profile` : "Your profile"}
            className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-info text-xs font-semibold text-white ring-2 ring-line-strong transition-all hover:ring-info focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt=""
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                className="h-8 w-8 object-cover"
              />
            ) : (
              <span aria-hidden="true">{initialsOf(userName)}</span>
            )}
          </Link>
        </motion.span>
      </div>
    </motion.header>
  );
}
