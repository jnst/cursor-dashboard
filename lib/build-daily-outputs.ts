import { addDays, startOfDay, subDays } from "date-fns";
import type { AgentBranch, RunSummary } from "./dashboard-types";
import { parseGithubPullRequestUrl } from "./github-url";

export type CountRequiringGithub = number | null;

export interface DailyOutput {
  dayStart: Date;
  commitCount: CountRequiringGithub;
  openedPullRequestCount: CountRequiringGithub;
  mergedPullRequestCount: CountRequiringGithub;
  startedRunCount: number;
}

interface BuildDailyOutputsInput {
  agents: {
    runsNewestFirst: Pick<RunSummary, "createdAt">[];
    branches: Pick<AgentBranch, "prUrl" | "pullRequest" | "nonMergeCommits">[];
  }[];
  now: Date;
  dayCount: number;
  isGithubConnected: boolean;
}

export const buildDailyOutputsOldestFirst = ({
  agents,
  now,
  dayCount,
  isGithubConnected,
}: BuildDailyOutputsInput): DailyOutput[] => {
  const commitTimeByOid = new Map<string, number>();
  const pullRequestByKey = new Map<
    string,
    { createdAtMs: number; mergedAtMs: number | null }
  >();
  const runStartTimes: number[] = [];

  for (const agent of agents) {
    for (const run of agent.runsNewestFirst) {
      runStartTimes.push(new Date(run.createdAt).getTime());
    }
    for (const branch of agent.branches) {
      for (const commit of branch.nonMergeCommits ?? []) {
        commitTimeByOid.set(commit.oid, new Date(commit.committedAt).getTime());
      }
      if (branch.prUrl && branch.pullRequest) {
        const { createdAt, mergedAt } = branch.pullRequest;
        pullRequestByKey.set(toCanonicalPullRequestKey(branch.prUrl), {
          createdAtMs: new Date(createdAt).getTime(),
          mergedAtMs: mergedAt ? new Date(mergedAt).getTime() : null,
        });
      }
    }
  }

  const commitTimes = [...commitTimeByOid.values()];
  const pullRequests = [...pullRequestByKey.values()];
  const today = startOfDay(now);

  return Array.from({ length: dayCount }, (_, index) => {
    const dayStart = subDays(today, dayCount - 1 - index);
    const startMs = dayStart.getTime();
    const endMs = addDays(dayStart, 1).getTime();
    const isInDay = (timeMs: number | null): boolean =>
      timeMs !== null && timeMs >= startMs && timeMs < endMs;

    return {
      dayStart,
      commitCount: isGithubConnected
        ? commitTimes.filter(isInDay).length
        : null,
      openedPullRequestCount: isGithubConnected
        ? pullRequests.filter(({ createdAtMs }) => isInDay(createdAtMs)).length
        : null,
      mergedPullRequestCount: isGithubConnected
        ? pullRequests.filter(({ mergedAtMs }) => isInDay(mergedAtMs)).length
        : null,
      startedRunCount: runStartTimes.filter(isInDay).length,
    };
  });
};

const toCanonicalPullRequestKey = (prUrl: string): string => {
  const pullRequest = parseGithubPullRequestUrl(prUrl);
  if (!pullRequest) return prUrl;
  const { owner, repo, number } = pullRequest;
  return `${owner}/${repo}#${number}`.toLowerCase();
};
