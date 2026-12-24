import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import DashboardLayout from "@/components/dashboard/DashboardLayout";
import type { Role, SidebarProps } from "@/components/dashboard/Sidebar";
import { clearSession, getSession } from "@/lib/auth";

/**
 * Renders a standalone route (such as /profile or /scan) inside the same
 * authenticated shell (sidebar + top bar) as the main dashboard. Clicking a
 * sidebar item navigates back to /Dashboard with that view selected.
 */
export default function StandaloneShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const [session, setSession] = useState(getSession());

  const role: Role = session?.user.role ?? "EMPLOYEE";
  const user = session?.user ?? { name: "User", email: "", role };

  const handleSignOut = () => {
    clearSession();
    setSession(null);
    navigate("/signin", { replace: true });
  };

  const handleNavigate = (pageId: string) => {
    if (!pageId || pageId === "dashboard") {
      navigate("/Dashboard");
      return;
    }
    navigate(`/Dashboard?view=${encodeURIComponent(pageId)}`);
  };

  const sidebarProps: SidebarProps = {
    user: {
      name: user.name,
      email: user.email,
      role: (user.role ?? role) as Role,
      avatar: (user as { avatarUrl?: string | null }).avatarUrl ?? undefined,
    },
    onSignOut: handleSignOut,
    activePage: "",
    onNavigate: handleNavigate,
  };

  return (
    <DashboardLayout
      currentView="Dashboard"
      pageTitle={title}
      pageSubtitle={subtitle}
      sidebarProps={sidebarProps}
    >
      {children}
    </DashboardLayout>
  );
}
