export type AgentStatus = "ACTIVE" | "IDLE" | "ARCHIVED" | "UNKNOWN";

export type RunStatus =
  | "CREATING"
  | "RUNNING"
  | "WAITING_FOR_BACKGROUND_WORK"
  | "FINISHED"
  | "ERROR"
  | "CANCELLED"
  | "EXPIRED"
  | "UNKNOWN";

export interface RunSummary {
  id: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CommitSummary {
  oid: string;
  committedAt: string;
}

export type PullRequestState = "OPEN" | "MERGED" | "CLOSED";

export interface PullRequestSummary {
  number: number;
  title: string;
  state: PullRequestState;
  isDraft: boolean;
  createdAt: string;
  mergedAt: string | null;
  additions: number;
  deletions: number;
}

export type NotLoadedFromGithub = null;

export interface AgentBranch {
  repoUrl: string;
  branch: string | null;
  prUrl: string | null;
  pullRequest: PullRequestSummary | NotLoadedFromGithub;
  nonMergeCommits: CommitSummary[] | NotLoadedFromGithub;
}

export type RunsState =
  | "loaded"
  | "skipped_by_agent_limit"
  | "rate_limited"
  | "failed";

export interface AgentSummary {
  id: string;
  name: string;
  status: AgentStatus;
  url: string | null;
  createdAt: string;
  updatedAt: string;
  runsState: RunsState;
  runsNewestFirst: RunSummary[];
  branches: AgentBranch[];
}

export type GithubErrorReason =
  | "unauthorized"
  | "rate_limited"
  | "unavailable"
  | "no_readable_repository";

export type GithubConnection =
  | { state: "connected" }
  | { state: "not_configured" }
  | { state: "error"; reason: GithubErrorReason };

export type DashboardWarning =
  | "github_partially_loaded"
  | "agent_list_truncated"
  | "agent_details_capped"
  | "cursor_rate_limited"
  | "agent_details_failed";

export interface DashboardData {
  source: "live" | "sample";
  generatedAt: string;
  windowDays: number;
  agents: AgentSummary[];
  github: GithubConnection;
  warnings: DashboardWarning[];
}

export interface RunDetail {
  id: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  durationMs: number | null;
  result: string | null;
}

export type ApiErrorCode =
  | "cursor_unauthorized"
  | "cursor_rate_limited"
  | "cursor_unavailable"
  | "not_found"
  | "invalid_request";

export interface ApiErrorBody {
  error: ApiErrorCode;
}
