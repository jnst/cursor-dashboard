import type { ApiErrorCode, DashboardData, RunDetail } from "./dashboard-types";

const API_ERROR_CODES: readonly ApiErrorCode[] = [
  "cursor_unauthorized",
  "cursor_rate_limited",
  "cursor_unavailable",
  "not_found",
  "invalid_request",
];

export class ApiRequestError extends Error {
  readonly code: ApiErrorCode | null;

  constructor(code: ApiErrorCode | null) {
    super(`API request failed: ${code ?? "unexpected"}`);
    this.name = "ApiRequestError";
    this.code = code;
  }
}

export const fetchDashboard = (): Promise<DashboardData> =>
  requestJson<DashboardData>("/api/dashboard");

export const fetchDashboardByManualRefresh = (): Promise<DashboardData> =>
  requestJson<DashboardData>("/api/dashboard?manualRefresh=true");

export const fetchRunDetail = ({
  agentId,
  runId,
}: {
  agentId: string;
  runId: string;
}): Promise<RunDetail> =>
  requestJson<RunDetail>(
    `/api/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}`,
  );

const requestJson = async <TOutput>(path: string): Promise<TOutput> => {
  let response: Response;
  try {
    response = await fetch(path, { headers: { Accept: "application/json" } });
  } catch {
    throw new ApiRequestError(null);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiRequestError(readErrorCode(body));
  }
  return body as TOutput;
};

const readErrorCode = (body: unknown): ApiErrorCode | null => {
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return null;
  }
  return API_ERROR_CODES.find((code) => code === body.error) ?? null;
};
