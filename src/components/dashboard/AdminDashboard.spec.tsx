import { afterEach, describe, expect, it, vi } from "vitest";
import { cloneElement, isValidElement, type ReactElement } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import AdminDashboard from "./AdminDashboard";
import { saveSession } from "@/lib/session";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
}));

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement }) =>
      isValidElement(children)
        ? cloneElement(children as ReactElement<{ width?: number; height?: number }>, {
            width: 800,
            height: 320,
          })
        : null,
  };
});

function login() {
  saveSession({
    token: "admin-token",
    user: {
      id: "admin",
      name: "Admin",
      email: "admin@test.invalid",
      role: "ADMIN",
      status: "ACTIVE",
      departmentId: null,
    },
  });
}

function mockDashboard(chart: Array<{ date: string; allocated: number; available: number }>) {
  apiGet.mockImplementation((url: string) => {
    if (url === "/reports/dashboard") {
      return Promise.resolve({
        assetsAvailable: 4,
        assetsAllocated: 2,
        maintenanceToday: 0,
        activeBookings: 0,
        upcomingReturns: 0,
        overdueReturns: 0,
        overdueList: [],
      });
    }
    if (url === "/reports/asset-activity") return Promise.resolve(chart);
    if (url.startsWith("/activity")) return Promise.resolve({ items: [] });
    return Promise.resolve({});
  });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("AdminDashboard asset activity chart", () => {
  it("shows the empty state when all activity counts are zero", async () => {
    login();
    mockDashboard([
      { date: "12 Dec", allocated: 0, available: 0 },
      { date: "13 Dec", allocated: 0, available: 0 },
    ]);

    render(<AdminDashboard onNavigate={vi.fn()} onSignOut={vi.fn()} />);

    expect(await screen.findByText("No asset activity yet")).toBeInTheDocument();
    expect(screen.queryByTestId("asset-activity-chart")).not.toBeInTheDocument();
  });

  it("renders the allocated and available bars when activity exists", async () => {
    login();
    mockDashboard([
      { date: "12 Dec", allocated: 3, available: 5 },
      { date: "13 Dec", allocated: 2, available: 6 },
    ]);

    const { container } = render(
      <AdminDashboard onNavigate={vi.fn()} onSignOut={vi.fn()} />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("asset-activity-chart")).toBeInTheDocument(),
    );
    expect(screen.queryByText("No asset activity yet")).not.toBeInTheDocument();
    const chart = screen.getByTestId("asset-activity-chart");
    expect(within(chart).getByText("Allocated")).toBeInTheDocument();
    expect(within(chart).getByText("Available")).toBeInTheDocument();
    expect(container.querySelector("svg.recharts-surface")).not.toBeNull();
    expect(container.querySelectorAll(".recharts-bar-rectangle").length).toBeGreaterThan(0);
  });
});
