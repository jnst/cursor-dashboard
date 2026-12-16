import "server-only";
import { subDays } from "date-fns";
import pLimit from "p-limit";
import type {
  AgentBranch,
  AgentSummary,
  DashboardData,
  DashboardWarning,
  GithubConnection,
  RunsState,
} from "~/lib/dashboard-types";
import {
  parseGithubPullRequestUrl,
  parseGithubRepoUrl,
  toHttpsUrlOrNull,
} from "~/lib/github-url";
import { isActiveRunStatus } from "~/lib/resolve-agent-board-state";
import {
  type CursorAgent,
  type CursorApiClient,
  CursorApiError,
  type CursorGitBranch,
  type CursorRun,
} from "./cursor-api";
import {
  fetchGithubActivity,
  GithubApiError,
  type GithubLookup,
  type GithubLookupResult,
} from "./github-api";

export const WINDOW_DAYS = 7;
const MAX_AGENT_PAGES = 3;
const MAX_DETAILED_AGENTS = 60;
const RUN_FETCH_CONCURRENCY = 4;
const IDLE_AGENT_RUNS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface CachedAgentRuns {
  agentUpdatedAt: string;
  latestRunId: string | null;
  fetchedAtMs: number;
  runsNewestFirst: CursorRun[];
}

export type RunsCache = Map<string, CachedAgentRuns>;
export type MergedPullRequestCache = Map<string, GithubLookupResult>;

interface BuildDashboardInput {
  cursorApi: CursorApiClient;
  githubToken: string | null;
  now: Date;
  runsCache: RunsCache;
  mergedPullRequestCache: MergedPullRequestCache;
  fetchFn?: typeof fetch;
}

export const buildDashboard = async ({
  cursorApi,
  githubToken,
  now,
  runsCache,
  mergedPullRequestCache,
  fetchFn = fetch,
}: BuildDashboardInput): Promise<DashboardData> => {
  const windowStart = subDays(now, WINDOW_DAYS);
  const { agents, isTruncated } = await listAgentsUntilWindowStart({
    cursorApi,
    windowStart,
  });

  const targetAgents = agents
    .filter(
      (agent) =>
        agent.status === "ACTIVE" || new Date(agent.updatedAt) >= windowStart,
    )
    .sort(compareActiveFirstThenRecentlyUpdated);
  const detailedAgents = targetAgents.slice(0, MAX_DETAILED_AGENTS);

  const runsByAgentId = await fetchRunsByAgentId({
    cursorApi,
    agents: detailedAgents,
    now,
    runsCache,
  });
  pruneRunsCache({ runsCache, agents: detailedAgents });

  const cursorBranches = [...runsByAgentId.values()].flatMap(
    ({ runsNewestFirst }) => runsNewestFirst[0]?.branches ?? [],
  );
  const { github, resultsByKey, hasUnreadableLookups } =
    await fetchGithubResults({
      githubToken,
      branches: cursorBranches,
      mergedPullRequestCache,
      fetchFn,
    });

  const summaries = targetAgents.map((agent): AgentSummary => {
    const agentRuns = runsByAgentId.get(agent.id);
    return {
      id: agent.id,
      name: agent.name,
      status: agent.status,
      url: toHttpsUrlOrNull(agent.url),
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
      runsState: agentRuns?.state ?? "skipped_by_agent_limit",
      runsNewestFirst: (agentRuns?.runsNewestFirst ?? []).map(
        ({ id, status, createdAt, updatedAt }) => ({
          id,
          status,
          createdAt,
          updatedAt,
        }),
      ),
      branches: (agentRuns?.runsNewestFirst[0]?.branches ?? []).map((branch) =>
        toAgentBranch({ branch, resultsByKey }),
      ),
    };
  });

  const states = new Set(summaries.map((summary) => summary.runsState));
  const warnings: DashboardWarning[] = [
    ...(hasUnreadableLookups ? (["github_partially_loaded"] as const) : []),
    ...(isTruncated ? (["agent_list_truncated"] as const) : []),
    ...(states.has("skipped_by_agent_limit")
      ? (["agent_details_capped"] as const)
      : []),
    ...(states.has("rate_limited") ? (["cursor_rate_limited"] as const) : []),
    ...(states.has("failed") ? (["agent_details_failed"] as const) : []),
  ];

  return {
    source: "live",
    generatedAt: now.toISOString(),
    windowDays: WINDOW_DAYS,
    agents: summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    github,
    warnings,
  };
};

const listAgentsUntilWindowStart = async ({
  cursorApi,
  windowStart,
}: {
  cursorApi: CursorApiClient;
  windowStart: Date;
}): Promise<{ agents: CursorAgent[]; isTruncated: boolean }> => {
  const windowStartIso = windowStart.toISOString();
  const agents: CursorAgent[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_AGENT_PAGES; page += 1) {
    const result = await cursorApi.listAgents({ cursor });
    agents.push(...result.items);
    cursor = result.nextCursor;
    if (!cursor) return { agents, isTruncated: false };

    const oldest = result.items.at(-1);
    const hasReachedWindowStart =
      oldest !== undefined &&
      oldest.updatedAt < windowStartIso &&
      isSortedByUpdatedAtDesc(result.items);
    if (hasReachedWindowStart) return { agents, isTruncated: false };
  }
  return { agents, isTruncated: true };
};

const isSortedByUpdatedAtDesc = (agents: CursorAgent[]): boolean =>
  agents.every(
    (agent, index) =>
      index === 0 || (agents[index - 1]?.updatedAt ?? "") >= agent.updatedAt,
  );

const compareActiveFirstThenRecentlyUpdated = (
  a: CursorAgent,
  b: CursorAgent,
): number => {
  const activeDiff =
    Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE");
  return activeDiff !== 0 ? activeDiff : b.updatedAt.localeCompare(a.updatedAt);
};

interface AgentRuns {
  state: RunsState;
  runsNewestFirst: CursorRun[];
}

const fetchRunsByAgentId = async ({
  cursorApi,
  agents,
  now,
  runsCache,
}: {
  cursorApi: CursorApiClient;
  agents: CursorAgent[];
  now: Date;
  runsCache: RunsCache;
}): Promise<Map<string, AgentRuns>> => {
  const limit = pLimit(RUN_FETCH_CONCURRENCY);
  let hasHitRateLimit = false;

  const entries = await Promise.all(
    agents.map((agent) =>
      limit(async (): Promise<[string, AgentRuns]> => {
        const cached = runsCache.get(agent.id);
        if (cached && canReuseCachedRuns({ cached, agent, now })) {
          return [
            agent.id,
            { state: "loaded", runsNewestFirst: cached.runsNewestFirst },
          ];
        }
        const lastKnownRuns = cached?.runsNewestFirst ?? [];
        if (hasHitRateLimit) {
          return [
            agent.id,
            { state: "rate_limited", runsNewestFirst: lastKnownRuns },
          ];
        }
        try {
          const runsNewestFirst = await cursorApi.listRunsNewestFirst({
            agentId: agent.id,
          });
          runsCache.set(agent.id, {
            agentUpdatedAt: agent.updatedAt,
            latestRunId: agent.latestRunId,
            fetchedAtMs: now.getTime(),
            runsNewestFirst,
          });
          return [agent.id, { state: "loaded", runsNewestFirst }];
        } catch (error) {
          if (!(error instanceof CursorApiError)) throw error;
          const isApiKeyRejected = error.kind === "unauthorized";
          if (isApiKeyRejected) throw error;
          if (error.kind === "rate_limited") hasHitRateLimit = true;
          return [
            agent.id,
            {
              state: error.kind === "rate_limited" ? "rate_limited" : "failed",
              runsNewestFirst: lastKnownRuns,
            },
          ];
        }
      }),
    ),
  );
  return new Map(entries);
};

const canReuseCachedRuns = ({
  cached,
  agent,
  now,
}: {
  cached: CachedAgentRuns;
  agent: CursorAgent;
  now: Date;
}): boolean =>
  agent.status !== "ACTIVE" &&
  cached.agentUpdatedAt === agent.updatedAt &&
  cached.latestRunId === agent.latestRunId &&
  !hasActiveRun(cached.runsNewestFirst) &&
  now.getTime() - cached.fetchedAtMs < IDLE_AGENT_RUNS_CACHE_TTL_MS;

const hasActiveRun = (runs: CursorRun[]): boolean =>
  runs.some((run) => isActiveRunStatus(run.status));

const pruneRunsCache = ({
  runsCache,
  agents,
}: {
  runsCache: RunsCache;
  agents: CursorAgent[];
}): void => {
  const activeIds = new Set(agents.map((agent) => agent.id));
  for (const agentId of runsCache.keys()) {
    if (!activeIds.has(agentId)) runsCache.delete(agentId);
  }
};

const fetchGithubResults = async ({
  githubToken,
  branches,
  mergedPullRequestCache,
  fetchFn,
}: {
  githubToken: string | null;
  branches: CursorGitBranch[];
  mergedPullRequestCache: MergedPullRequestCache;
  fetchFn: typeof fetch;
}): Promise<{
  github: GithubConnection;
  resultsByKey: Map<string, GithubLookupResult>;
  hasUnreadableLookups: boolean;
}> => {
  const resultsByKey = new Map<string, GithubLookupResult>();
  if (!githubToken) {
    return {
      github: { state: "not_configured" },
      resultsByKey,
      hasUnreadableLookups: false,
    };
  }

  const lookupsByKey = new Map<string, GithubLookup>();
  for (const branch of branches) {
    const keyed = toGithubLookup(branch);
    if (!keyed) continue;
    const cachedResult = mergedPullRequestCache.get(keyed.key);
    if (cachedResult) resultsByKey.set(keyed.key, cachedResult);
    else lookupsByKey.set(keyed.key, keyed.lookup);
  }
  const keysInUse = new Set([...resultsByKey.keys(), ...lookupsByKey.keys()]);
  for (const key of mergedPullRequestCache.keys()) {
    if (!keysInUse.has(key)) mergedPullRequestCache.delete(key);
  }
  const keys = [...lookupsByKey.keys()];
  if (keys.length === 0) {
    return {
      github: { state: "connected" },
      resultsByKey,
      hasUnreadableLookups: false,
    };
  }

  try {
    const results = await fetchGithubActivity({
      token: githubToken,
      lookups: [...lookupsByKey.values()],
      fetchFn,
    });
    results.forEach((result, index) => {
      const key = keys[index];
      if (!key) return;
      resultsByKey.set(key, result);
      if (result.pullRequest?.state === "MERGED") {
        mergedPullRequestCache.set(key, result);
      }
    });
  } catch (error) {
    if (!(error instanceof GithubApiError)) throw error;
    return {
      github: { state: "error", reason: error.kind },
      resultsByKey,
      hasUnreadableLookups: false,
    };
  }

  const readableLookupCount = [...resultsByKey.values()].filter(
    (result) => result.nonMergeCommits !== null,
  ).length;
  if (readableLookupCount === 0) {
    return {
      github: { state: "error", reason: "no_readable_repository" },
      resultsByKey,
      hasUnreadableLookups: false,
    };
  }
  return {
    github: { state: "connected" },
    resultsByKey,
    hasUnreadableLookups: readableLookupCount < resultsByKey.size,
  };
};

const toGithubLookup = ({
  repoUrl,
  branch,
  prUrl,
}: CursorGitBranch): { key: string; lookup: GithubLookup } | null => {
  const pullRequest = prUrl ? parseGithubPullRequestUrl(prUrl) : null;
  if (pullRequest) {
    const { owner, repo, number } = pullRequest;
    return {
      key: `pr:${owner}/${repo}#${number}`.toLowerCase(),
      lookup: { kind: "pull_request", owner, repo, number },
    };
  }
  const repository = parseGithubRepoUrl(repoUrl);
  if (repository && branch && !prUrl) {
    const { owner, repo } = repository;
    return {
      key: `${`branch:${owner}/${repo}`.toLowerCase()}@${branch}`,
      lookup: { kind: "branch", owner, repo, branch },
    };
  }
  return null;
};

const toAgentBranch = ({
  branch,
  resultsByKey,
}: {
  branch: CursorGitBranch;
  resultsByKey: Map<string, GithubLookupResult>;
}): AgentBranch => {
  const key = toGithubLookup(branch)?.key;
  const result = key ? resultsByKey.get(key) : undefined;
  return {
    repoUrl: branch.repoUrl,
    branch: branch.branch,
    prUrl: toHttpsUrlOrNull(branch.prUrl),
    pullRequest: result?.pullRequest ?? null,
    nonMergeCommits: result?.nonMergeCommits ?? null,
  };
};
