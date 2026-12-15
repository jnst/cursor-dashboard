import type {
  AgentBranch,
  AgentSummary,
  PullRequestSummary,
  RunSummary,
} from "../../dashboard-types";

export const createRun = (overrides: Partial<RunSummary> = {}): RunSummary => ({
  id: "run-1",
  status: "FINISHED",
  createdAt: "2026-11-14T01:00:00.000Z",
  updatedAt: "2026-11-14T01:30:00.000Z",
  ...overrides,
});

export const createPullRequest = (
  overrides: Partial<PullRequestSummary> = {},
): PullRequestSummary => ({
  number: 1,
  title: "変更",
  state: "OPEN",
  isDraft: false,
  createdAt: "2026-11-14T01:10:00.000Z",
  mergedAt: null,
  additions: 10,
  deletions: 2,
  ...overrides,
});

export const createBranch = (
  overrides: Partial<AgentBranch> = {},
): AgentBranch => ({
  repoUrl: "github.com/example-org/example-app",
  branch: "cursor/change-a1b2",
  prUrl: "https://github.com/example-org/example-app/pull/1",
  pullRequest: createPullRequest(),
  nonMergeCommits: [],
  ...overrides,
});

export const createAgent = (
  overrides: Partial<AgentSummary> = {},
): AgentSummary => ({
  id: "agent-1",
  name: "エージェント",
  status: "IDLE",
  url: "https://cursor.com/agents/agent-1",
  createdAt: "2026-11-14T01:00:00.000Z",
  updatedAt: "2026-11-14T01:30:00.000Z",
  runsState: "loaded",
  runsNewestFirst: [createRun()],
  branches: [],
  ...overrides,
});
