import type {
  AgentBranch,
  AgentStatus,
  RunStatus,
  RunSummary,
  RunsState,
} from "./dashboard-types";

export type BoardColumn = "running" | "waiting" | "done";

export type BoardReason =
  | "run_creating"
  | "run_running"
  | "run_waiting_background"
  | "run_error"
  | "run_cancelled"
  | "run_expired"
  | "pull_request_open"
  | "pull_request_draft"
  | "pull_request_unknown"
  | "reply_without_pull_request"
  | "runs_unknown"
  | "archived"
  | "pull_request_merged"
  | "pull_request_closed";

export interface AgentBoardState {
  column: BoardColumn;
  reason: BoardReason;
}

interface ResolveAgentBoardStateInput {
  status: AgentStatus;
  runsState: RunsState;
  runsNewestFirst: Pick<RunSummary, "status">[];
  branches: Pick<AgentBranch, "prUrl" | "pullRequest">[];
}

const ACTIVE_RUN_STATUSES: readonly RunStatus[] = [
  "CREATING",
  "RUNNING",
  "WAITING_FOR_BACKGROUND_WORK",
];

export const isActiveRunStatus = (status: RunStatus): boolean =>
  ACTIVE_RUN_STATUSES.includes(status);

export const resolveAgentBoardState = ({
  status,
  runsState,
  runsNewestFirst,
  branches,
}: ResolveAgentBoardStateInput): AgentBoardState => {
  const latestRunStatus = runsNewestFirst[0]?.status ?? null;

  if (status === "ARCHIVED") return { column: "done", reason: "archived" };

  const isAgentWorking =
    status === "ACTIVE" ||
    (latestRunStatus !== null && isActiveRunStatus(latestRunStatus));
  if (isAgentWorking) {
    return { column: "running", reason: resolveRunningReason(latestRunStatus) };
  }

  const pullRequestBranches = branches.filter((branch) => branch.prUrl);
  const pullRequests = pullRequestBranches.flatMap((branch) =>
    branch.pullRequest ? [branch.pullRequest] : [],
  );
  const hasUnknownPullRequest =
    pullRequests.length < pullRequestBranches.length;
  const openPullRequests = pullRequests.filter(
    (pullRequest) => pullRequest.state === "OPEN",
  );
  const areAllPullRequestsSettled =
    pullRequests.length > 0 &&
    !hasUnknownPullRequest &&
    openPullRequests.length === 0;
  if (areAllPullRequestsSettled) {
    const hasMerged = pullRequests.some(
      (pullRequest) => pullRequest.state === "MERGED",
    );
    return {
      column: "done",
      reason: hasMerged ? "pull_request_merged" : "pull_request_closed",
    };
  }

  if (latestRunStatus === "ERROR") {
    return { column: "waiting", reason: "run_error" };
  }
  if (latestRunStatus === "CANCELLED") {
    return { column: "waiting", reason: "run_cancelled" };
  }
  if (latestRunStatus === "EXPIRED") {
    return { column: "waiting", reason: "run_expired" };
  }

  if (openPullRequests.length > 0) {
    const isAllDraft = openPullRequests.every(
      (pullRequest) => pullRequest.isDraft,
    );
    return {
      column: "waiting",
      reason: isAllDraft ? "pull_request_draft" : "pull_request_open",
    };
  }
  if (hasUnknownPullRequest) {
    return { column: "waiting", reason: "pull_request_unknown" };
  }

  const hasNoRunInformation =
    runsState !== "loaded" && runsNewestFirst.length === 0;
  if (hasNoRunInformation) {
    return { column: "waiting", reason: "runs_unknown" };
  }
  return { column: "waiting", reason: "reply_without_pull_request" };
};

const resolveRunningReason = (
  latestRunStatus: RunStatus | null,
): BoardReason => {
  if (latestRunStatus === "CREATING") return "run_creating";
  if (latestRunStatus === "WAITING_FOR_BACKGROUND_WORK") {
    return "run_waiting_background";
  }
  return "run_running";
};
