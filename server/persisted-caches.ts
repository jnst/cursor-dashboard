import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { DashboardData, RunDetail } from "~/lib/dashboard-types";
import type {
  CachedAgentRuns,
  MergedPullRequestCache,
  RunsCache,
} from "./dashboard";
import type { GithubLookupResult } from "./github-api";

const CACHE_FORMAT_VERSION = 1;
const OWNER_ONLY_DIRECTORY_MODE = 0o700;
const OWNER_ONLY_FILE_MODE = 0o600;

export interface CachedDashboard {
  fetchedAtMs: number;
  data: DashboardData;
}

export interface PersistedCaches {
  runsCache: RunsCache;
  mergedPullRequestCache: MergedPullRequestCache;
  endedRunDetailCache: Map<string, RunDetail>;
  latestDashboard: CachedDashboard | null;
}

export const createEmptyCaches = (): PersistedCaches => ({
  runsCache: new Map(),
  mergedPullRequestCache: new Map(),
  endedRunDetailCache: new Map(),
  latestDashboard: null,
});

export const resolveCacheFilePathPerCredentials = (
  credentials: readonly (string | null)[],
): string => {
  const credentialsHash = createHash("sha256")
    .update(JSON.stringify(credentials))
    .digest("hex")
    .slice(0, 16);
  return join(
    homedir(),
    ".cache",
    "cursor-dashboard",
    `${credentialsHash}.json`,
  );
};

export const readCachesOrEmpty = async (
  filePath: string,
): Promise<PersistedCaches> => {
  try {
    const file = cacheFileSchema.parse(
      JSON.parse(await readFile(filePath, "utf8")),
    );
    return {
      runsCache: new Map(file.runs),
      mergedPullRequestCache: new Map(file.mergedPullRequests),
      endedRunDetailCache: new Map(file.endedRunDetails),
      latestDashboard: file.latestDashboard,
    };
  } catch {
    return createEmptyCaches();
  }
};

export const writeCachesAtomically = async ({
  filePath,
  caches,
}: {
  filePath: string;
  caches: PersistedCaches;
}): Promise<void> => {
  const file: CacheFile = {
    version: CACHE_FORMAT_VERSION,
    runs: [...caches.runsCache],
    mergedPullRequests: [...caches.mergedPullRequestCache],
    endedRunDetails: [...caches.endedRunDetailCache],
    latestDashboard: caches.latestDashboard,
  };
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  await mkdir(dirname(filePath), {
    recursive: true,
    mode: OWNER_ONLY_DIRECTORY_MODE,
  });
  await writeFile(temporaryPath, JSON.stringify(file), {
    mode: OWNER_ONLY_FILE_MODE,
  });
  await rename(temporaryPath, filePath);
};

const cacheEntriesSchema = <TValue>() =>
  z.array(z.tuple([z.string(), z.custom<TValue>(isObject)]));

const isObject = (value: unknown): boolean =>
  typeof value === "object" && value !== null;

const cacheFileSchema = z.object({
  version: z.literal(CACHE_FORMAT_VERSION),
  runs: cacheEntriesSchema<CachedAgentRuns>(),
  mergedPullRequests: cacheEntriesSchema<GithubLookupResult>(),
  endedRunDetails: cacheEntriesSchema<RunDetail>(),
  latestDashboard: z
    .object({
      fetchedAtMs: z.number(),
      data: z.custom<DashboardData>(isObject),
    })
    .nullable(),
});

type CacheFile = z.infer<typeof cacheFileSchema>;
