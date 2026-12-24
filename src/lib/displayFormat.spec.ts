import { describe, expect, it } from "vitest";
import {
  formatAuditSummary,
  formatPersonName,
  formatRoleLabel,
  humanizeAction,
} from "./displayFormat";

describe("displayFormat", () => {
  it("normalises all-caps names without touching normal names", () => {
    expect(formatPersonName("BHAVESH SABNANI")).toBe("Bhavesh Sabnani");
    expect(formatPersonName("Priya Sharma")).toBe("Priya Sharma");
    expect(formatPersonName("MARY-JANE WATSON")).toBe("Mary-Jane Watson");
  });

  it("formats role enums", () => {
    expect(formatRoleLabel("DEPARTMENT_HEAD")).toBe("Department Head");
    expect(formatRoleLabel("ASSET_MANAGER")).toBe("Asset Manager");
    expect(formatRoleLabel("EMPLOYEE")).toBe("Employee");
    expect(formatRoleLabel("TransferRequest")).toBe("Transfer Request");
  });

  it("humanises raw and spaced action strings", () => {
    expect(humanizeAction("User Password_changed")).toBe("Changed password");
    expect(humanizeAction("Audit Copilot_decision_approved")).toBe(
      "Approved AuditLens proposal",
    );
    expect(humanizeAction("asset.returned")).toBe("Returned asset");
  });

  it("builds readable summaries from metadata and never prints CUIDs", () => {
    const s = formatAuditSummary({
      action: "asset.returned",
      entityId: "cm12345678901234567890",
      metadata: { assetTag: "AF-0012", conditionOnReturn: "GOOD", holderUserId: "cm12345678901234567890" },
    });
    expect(s).toBe("Returned AF-0012 · condition Good");
    expect(s).not.toContain("cm12345678901234567890");

    expect(
      formatAuditSummary({
        action: "audit.created",
        metadata: { name: "Q3 IT Audit", itemCount: 1 },
      }),
    ).toBe('Audit cycle "Q3 IT Audit" (1 item)');
  });
});
