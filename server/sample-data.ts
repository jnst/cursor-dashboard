import "server-only";
import { subDays, subHours, subMinutes } from "date-fns";
import type {
  AgentBranch,
  AgentStatus,
  AgentSummary,
  CommitSummary,
  DashboardData,
  PullRequestState,
  RunDetail,
  RunStatus,
  RunSummary,
} from "~/lib/dashboard-types";
import { WINDOW_DAYS } from "./dashboard";

const SAMPLE_REPO_URL = "github.com/example-org/example-app";

interface SampleRun {
  status: RunStatus;
  startedAt: Date;
  endedAt: Date;
}

interface SamplePullRequest {
  number: number;
  title: string;
  state: PullRequestState;
  isDraft?: boolean;
  createdAt: Date;
  mergedAt?: Date;
  commitDates: Date[];
}

interface SampleAgent {
  name: string;
  status: AgentStatus;
  runsOldestFirst: SampleRun[];
  branch?: string;
  pullRequest?: SamplePullRequest;
}

export const buildSampleDashboard = ({ now }: { now: Date }): DashboardData => {
  const agents = buildSampleAgents(now).map(toAgentSummary);
  return {
    source: "sample",
    generatedAt: now.toISOString(),
    windowDays: WINDOW_DAYS,
    agents: agents.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    github: { state: "connected" },
    warnings: [],
  };
};

export const buildSampleRunDetail = ({
  agentId,
  runId,
  now,
}: {
  agentId: string;
  runId: string;
  now: Date;
}): RunDetail | null => {
  const agent = buildSampleAgents(now)
    .map(toAgentSummary)
    .find((candidate) => candidate.id === agentId);
  const run = agent?.runsNewestFirst.find(
    (candidate) => candidate.id === runId,
  );
  if (!agent || !run) return null;

  const isFinished = run.status === "FINISHED";
  const isEnded = isFinished || run.status === "ERROR";
  return {
    ...run,
    durationMs: isEnded
      ? new Date(run.updatedAt).getTime() - new Date(run.createdAt).getTime()
      : null,
    result: isFinished
      ? `（サンプル）「${agent.name}」の作業を終えました。変更内容をまとめ、テストが通ることを確認しています。`
      : null,
  };
};

const buildSampleAgents = (now: Date): SampleAgent[] => [
  {
    name: "注文履歴の CSV エクスポートを追加",
    status: "ACTIVE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(now, 3),
        endedAt: subMinutes(subHours(now, 2), 20),
      },
      {
        status: "RUNNING",
        startedAt: subMinutes(now, 12),
        endedAt: subMinutes(now, 1),
      },
    ],
    branch: "cursor/order-history-csv-a1b2",
    pullRequest: {
      number: 101,
      title: "注文履歴の CSV エクスポートを追加",
      state: "OPEN",
      isDraft: true,
      createdAt: subMinutes(subHours(now, 2), 25),
      commitDates: [
        subMinutes(subHours(now, 2), 40),
        subMinutes(subHours(now, 2), 25),
        subMinutes(now, 4),
      ],
    },
  },
  {
    name: "E2E テストの待機処理を安定させる",
    status: "ACTIVE",
    runsOldestFirst: [
      {
        status: "WAITING_FOR_BACKGROUND_WORK",
        startedAt: subMinutes(now, 38),
        endedAt: subMinutes(now, 2),
      },
    ],
    branch: "cursor/stabilize-e2e-waits-c3d4",
  },
  {
    name: "検索 API の応答時間を調査",
    status: "ACTIVE",
    runsOldestFirst: [
      {
        status: "CREATING",
        startedAt: subMinutes(now, 1),
        endedAt: subMinutes(now, 1),
      },
    ],
  },
  {
    name: "プロフィール画面のバリデーション修正",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(now, 5),
        endedAt: subMinutes(subHours(now, 4), 30),
      },
      {
        status: "FINISHED",
        startedAt: subMinutes(now, 95),
        endedAt: subMinutes(now, 70),
      },
    ],
    branch: "cursor/profile-validation-e5f6",
    pullRequest: {
      number: 98,
      title: "プロフィール画面のバリデーション修正",
      state: "OPEN",
      createdAt: subMinutes(subHours(now, 4), 35),
      commitDates: [
        subMinutes(subHours(now, 4), 40),
        subMinutes(now, 80),
        subMinutes(now, 72),
      ],
    },
  },
  {
    name: "通知メールのテンプレート差し替え",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "ERROR",
        startedAt: subMinutes(now, 50),
        endedAt: subMinutes(now, 44),
      },
    ],
    branch: "cursor/notification-template-g7h8",
  },
  {
    name: "決済エラーの原因を調べて報告",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subMinutes(subHours(now, 2), 10),
        endedAt: subMinutes(subHours(now, 1), 50),
      },
    ],
  },
  {
    name: "管理画面の一覧にページネーションを追加",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(now, 7),
        endedAt: subMinutes(subHours(now, 6), 15),
      },
    ],
    branch: "cursor/admin-pagination-i9j0",
    pullRequest: {
      number: 95,
      title: "管理画面の一覧にページネーションを追加",
      state: "MERGED",
      createdAt: subMinutes(subHours(now, 6), 20),
      mergedAt: subHours(now, 4),
      commitDates: [
        subMinutes(subHours(now, 6), 45),
        subMinutes(subHours(now, 6), 20),
      ],
    },
  },
  {
    name: "依存パッケージの更新",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(subDays(now, 1), 2),
        endedAt: subHours(subDays(now, 1), 1),
      },
    ],
    branch: "cursor/update-dependencies-k1l2",
    pullRequest: {
      number: 92,
      title: "依存パッケージの更新",
      state: "MERGED",
      createdAt: subHours(subDays(now, 1), 1),
      mergedAt: subDays(now, 1),
      commitDates: [
        subMinutes(subHours(subDays(now, 1), 1), 30),
        subMinutes(subHours(subDays(now, 1), 1), 5),
      ],
    },
  },
  {
    name: "古いバッチ処理の削除",
    status: "ARCHIVED",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(subDays(now, 2), 3),
        endedAt: subHours(subDays(now, 2), 2),
      },
    ],
    branch: "cursor/remove-legacy-batch-m3n4",
    pullRequest: {
      number: 88,
      title: "古いバッチ処理の削除",
      state: "CLOSED",
      createdAt: subHours(subDays(now, 2), 2),
      commitDates: [subMinutes(subHours(subDays(now, 2), 2), 10)],
    },
  },
  {
    name: "ログ出力の項目を整理",
    status: "IDLE",
    runsOldestFirst: [
      {
        status: "FINISHED",
        startedAt: subHours(subDays(now, 3), 4),
        endedAt: subHours(subDays(now, 3), 3),
      },
      {
        status: "FINISHED",
        startedAt: subHours(subDays(now, 3), 2),
        endedAt: subMinutes(subHours(subDays(now, 3), 1), 30),
      },
    ],
    branch: "cursor/tidy-log-fields-o5p6",
    pullRequest: {
      number: 85,
      title: "ログ出力の項目を整理",
      state: "MERGED",
      createdAt: subHours(subDays(now, 3), 3),
      mergedAt: subHours(subDays(now, 3), 1),
      commitDates: [
        subMinutes(subHours(subDays(now, 3), 3), 20),
        subMinutes(subHours(subDays(now, 3), 3), 5),
        subMinutes(subHours(subDays(now, 3), 1), 40),
      ],
    },
  },
];

const toAgentSummary = (agent: SampleAgent, index: number): AgentSummary => {
  const agentId = `sample-agent-${index + 1}`;
  const runsNewestFirst = agent.runsOldestFirst
    .map(
      (run, runIndex): RunSummary => ({
        id: `${agentId}-run-${runIndex + 1}`,
        status: run.status,
        createdAt: run.startedAt.toISOString(),
        updatedAt: run.endedAt.toISOString(),
      }),
    )
    .reverse();

  return {
    id: agentId,
    name: agent.name,
    status: agent.status,
    url: null,
    createdAt: runsNewestFirst.at(-1)?.createdAt ?? "",
    updatedAt: runsNewestFirst[0]?.updatedAt ?? "",
    runsState: "loaded",
    runsNewestFirst,
    branches: agent.branch
      ? [
          toAgentBranch({
            agentId,
            branch: agent.branch,
            pullRequest: agent.pullRequest,
          }),
        ]
      : [],
  };
};

const toAgentBranch = ({
  agentId,
  branch,
  pullRequest,
}: {
  agentId: string;
  branch: string;
  pullRequest?: SamplePullRequest;
}): AgentBranch => {
  if (!pullRequest) {
    return {
      repoUrl: SAMPLE_REPO_URL,
      branch,
      prUrl: null,
      pullRequest: null,
      nonMergeCommits: [],
    };
  }
  return {
    repoUrl: SAMPLE_REPO_URL,
    branch,
    prUrl: `https://${SAMPLE_REPO_URL}/pull/${pullRequest.number}`,
    pullRequest: {
      number: pullRequest.number,
      title: pullRequest.title,
      state: pullRequest.state,
      isDraft: pullRequest.isDraft ?? false,
      createdAt: pullRequest.createdAt.toISOString(),
      mergedAt: pullRequest.mergedAt?.toISOString() ?? null,
      additions: pullRequest.commitDates.length * 42,
      deletions: pullRequest.commitDates.length * 7,
    },
    nonMergeCommits: pullRequest.commitDates.map(
      (date, commitIndex): CommitSummary => ({
        oid: `${agentId}-commit-${commitIndex + 1}`,
        committedAt: date.toISOString(),
      }),
    ),
  };
};
