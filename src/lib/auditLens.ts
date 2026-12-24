import { getToken } from "@/lib/session";

export interface AuditLensFinding {
  id: string;
  state: string;
  payload: {
    mode: string;
    finding: {
      category: string;
      result: string | null;
      cause: string;
      confidence: number;
      recommended_action: string;
      refused: boolean;
      policy_refs: { clause_id: string; quote: string }[];
    };
    evidence: { id: string; tool: string; data: Record<string, unknown> }[];
  };
}

/** Same-origin reverse proxy only: the user's JWT never goes to a URL from a model. */
export async function auditLensRequest<T>(
  path: string,
  body?: unknown,
): Promise<T> {
  const token = getToken();
  if (!token) throw new Error("Sign in before using AuditLens.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 100_000);
  try {
    const response = await fetch(`/copilot-api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(
        typeof data.detail === "string"
          ? data.detail
          : `Copilot request failed (${response.status}).`,
      );
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}
