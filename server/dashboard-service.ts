import "server-only";
import type { DashboardData, RunDetail } from "~/lib/dashboard-types";
import { CACHE_TTL_EXPIRING_BEFORE_NEXT_AUTO_REFRESH_MS } from "~/lib/refresh-policy";
import { type CursorApiClient, createCursorApiClient } from "./cursor-api";
import { buildDashboard } from "./dashboard";
import { getServerEnv } from "./env";
import {
  type PersistedCaches,
  readCachesOrEmpty,
  resolveCacheFilePathPerCredentials,
  writeCachesAtomically,
} from "./persisted-caches";
import { buildSampleDashboard, buildSampleRunDetail } from "./sample-data";

const MIN_MANUAL_REFRESH_INTERVAL_MS = 15_000;
const MAX_CACHED_RUN_DETAILS = 300;
const ENDED_RUN_STATUSES = new Set([
  "FINISHED",
  "ERROR",
  "CANCELLED",
  "EXPIRED",
]);

let cachesLoadedOnce: Promise<PersistedCaches> | null = null;
let previousWrite: Promise<void> = Promise.resolve();
let inFlightDashboard: Promise<DashboardData> | null = null;

export const loadDashboard = async ({
  now,
  isManualRefresh,
}: {
  now: Date;
  isManualRefresh: boolean;
}): Promise<DashboardData> => {
  const cursorApi = createClientFromEnv();
  if (!cursorApi) return buildSampleDashboard({ now });

  const caches = await loadCaches();
  const reusableAgeMs = isManualRefresh
    ? MIN_MANUAL_REFRESH_INTERVAL_MS
    : CACHE_TTL_EXPIRING_BEFORE_NEXT_AUTO_REFRESH_MS;
  if (
    caches.latestDashboard &&
    isYoungerThan({
      fetchedAtMs: caches.latestDashboard.fetchedAtMs,
      now,
      maxAgeMs: reusableAgeMs,
    })
  ) {
    return caches.latestDashboard.data;
  }
  inFlightDashboard ??= buildDashboard({
    cursorApi,
    githubToken: getServerEnv().githubToken,
    now,
    runsCache: caches.runsCache,
    mergedPullRequestCache: caches.mergedPullRequestCache,
  })
    .then(async (data) => {
      caches.latestDashboard = { fetchedAtMs: now.getTime(), data };
      await persistCachesBestEffort(caches);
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
  const caches = await loadCaches();
  const cached = caches.endedRunDetailCache.get(cacheKey);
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
    caches.endedRunDetailCache.set(cacheKey, detail);
    evictOldestRunDetailOverLimit(caches.endedRunDetailCache);
    await persistCachesBestEffort(caches);
  }
  return detail;
};

const isYoungerThan = ({
  fetchedAtMs,
  now,
  maxAgeMs,
}: {
  fetchedAtMs: number;
  now: Date;
  maxAgeMs: number;
}): boolean => {
  const ageMs = now.getTime() - fetchedAtMs;
  return ageMs >= 0 && ageMs < maxAgeMs;
};

const loadCaches = (): Promise<PersistedCaches> => {
  cachesLoadedOnce ??= readCachesOrEmpty(resolveCacheFilePath());
  return cachesLoadedOnce;
};

const persistCachesBestEffort = (caches: PersistedCaches): Promise<void> => {
  previousWrite = previousWrite
    .then(() =>
      writeCachesAtomically({ filePath: resolveCacheFilePath(), caches }),
    )
    .catch((error: unknown) => {
      console.warn("Failed to persist dashboard caches", error);
    });
  return previousWrite;
};

const resolveCacheFilePath = (): string => {
  const { cloudAgentsApiKey, cloudAgentsApiBaseUrlOverride, githubToken } =
    getServerEnv();
  return resolveCacheFilePathPerCredentials([
    cloudAgentsApiKey,
    cloudAgentsApiBaseUrlOverride,
    githubToken,
  ]);
};

const evictOldestRunDetailOverLimit = (
  runDetailCache: Map<string, RunDetail>,
): void => {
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
