import "server-only";
import type { DashboardData, RunDetail } from "~/lib/dashboard-types";
import { type CursorApiClient, createCursorApiClient } from "./cursor-api";
import { buildDashboard, type RunsCache } from "./dashboard";
import { getServerEnv } from "./env";
import { buildSampleDashboard, buildSampleRunDetail } from "./sample-data";

const DASHBOARD_CACHE_TTL_MS = 15_000;
const MAX_CACHED_RUN_DETAILS = 300;
const ENDED_RUN_STATUSES = new Set([
  "FINISHED",
  "ERROR",
  "CANCELLED",
  "EXPIRED",
]);

const runsCache: RunsCache = new Map();
const runDetailCache = new Map<string, RunDetail>();
let cachedDashboard: { expiresAtMs: number; data: DashboardData } | null = null;
let inFlightDashboard: Promise<DashboardData> | null = null;

export const loadDashboard = async ({
  now,
}: {
  now: Date;
}): Promise<DashboardData> => {
  const cursorApi = createClientFromEnv();
  if (!cursorApi) return buildSampleDashboard({ now });

  if (cachedDashboard && cachedDashboard.expiresAtMs > now.getTime()) {
    return cachedDashboard.data;
  }
  inFlightDashboard ??= buildDashboard({
    cursorApi,
    githubToken: getServerEnv().githubToken,
    now,
    runsCache,
  })
    .then((data) => {
      cachedDashboard = {
        expiresAtMs: now.getTime() + DASHBOARD_CACHE_TTL_MS,
        data,
      };
      return data;
    })
    .finally(() => {
      inFlightDashboard = null;
    });
  return inFlightDashboard;
};

export const loadRunDetail = async ({
  agentId,
  runId,
  now,
}: {
  agentId: string;
  runId: string;
  now: Date;
}): Promise<RunDetail | null> => {
  const cursorApi = createClientFromEnv();
  if (!cursorApi) return buildSampleRunDetail({ agentId, runId, now });

  const cacheKey = `${agentId}/${runId}`;
  const cached = runDetailCache.get(cacheKey);
  if (cached) return cached;

  const run = await cursorApi.getRun({ agentId, runId });
  const detail: RunDetail = {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    durationMs: run.durationMs,
    result: run.result,
  };
  const isImmutable = ENDED_RUN_STATUSES.has(detail.status);
  if (isImmutable) {
    runDetailCache.set(cacheKey, detail);
    evictOldestRunDetailOverLimit();
  }
  return detail;
};

const evictOldestRunDetailOverLimit = (): void => {
  const oldestKey = runDetailCache.keys().next().value;
  if (runDetailCache.size > MAX_CACHED_RUN_DETAILS && oldestKey) {
    runDetailCache.delete(oldestKey);
  }
};

const createClientFromEnv = (): CursorApiClient | null => {
  const { cloudAgentsApiKey, cloudAgentsApiBaseUrlOverride } = getServerEnv();
  if (!cloudAgentsApiKey) return null;
  return createCursorApiClient({
    apiKey: cloudAgentsApiKey,
    ...(cloudAgentsApiBaseUrlOverride
      ? { baseUrl: cloudAgentsApiBaseUrlOverride }
      : {}),
  });
};
