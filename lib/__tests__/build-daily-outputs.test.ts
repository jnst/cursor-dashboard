import { describe, expect, it } from "vitest";
import { buildDailyOutputsOldestFirst } from "../build-daily-outputs";
import {
  createAgent,
  createBranch,
  createPullRequest,
  createRun,
} from "./helpers/factories";

const NOW = new Date("2026-11-14T12:00:00+09:00");
const TODAY_START_UTC = "2026-11-13T15:00:00.000Z";
const JUST_BEFORE_TODAY_UTC = "2026-11-13T14:59:59.999Z";

const buildToday = (
  agents: Parameters<typeof buildDailyOutputsOldestFirst>[0]["agents"],
) =>
  buildDailyOutputsOldestFirst({
    agents,
    now: NOW,
    dayCount: 2,
    isGithubConnected: true,
  });

describe("buildDailyOutputsOldestFirst", () => {
  it("古い日から順に、指定した日数ぶんの集計を返す", () => {
    const outputs = buildDailyOutputsOldestFirst({
      agents: [],
      now: NOW,
      dayCount: 3,
      isGithubConnected: true,
    });

    expect(outputs).toEqual([
      {
        dayStart: new Date("2026-11-11T15:00:00.000Z"),
        commitCount: 0,
        openedPullRequestCount: 0,
        mergedPullRequestCount: 0,
        startedRunCount: 0,
      },
      {
        dayStart: new Date("2026-11-12T15:00:00.000Z"),
        commitCount: 0,
        openedPullRequestCount: 0,
        mergedPullRequestCount: 0,
        startedRunCount: 0,
      },
      {
        dayStart: new Date(TODAY_START_UTC),
        commitCount: 0,
        openedPullRequestCount: 0,
        mergedPullRequestCount: 0,
        startedRunCount: 0,
      },
    ]);
  });

  it("日本時間の 0 時ちょうどのコミットは今日に、その直前のコミットは昨日に数える", () => {
    const agent = createAgent({
      runsNewestFirst: [],
      branches: [
        createBranch({
          pullRequest: null,
          prUrl: null,
          nonMergeCommits: [
            { oid: "a", committedAt: TODAY_START_UTC },
            { oid: "b", committedAt: JUST_BEFORE_TODAY_UTC },
            { oid: "c", committedAt: "2026-11-14T02:00:00.000Z" },
          ],
        }),
      ],
    });

    const [yesterday, today] = buildToday([agent]);

    expect(yesterday?.commitCount).toBe(1);
    expect(today?.commitCount).toBe(2);
  });

  it("PR は作成した日とマージした日に、それぞれ 1 件として数える", () => {
    const agent = createAgent({
      runsNewestFirst: [],
      branches: [
        createBranch({
          pullRequest: createPullRequest({
            state: "MERGED",
            createdAt: JUST_BEFORE_TODAY_UTC,
            mergedAt: TODAY_START_UTC,
          }),
        }),
      ],
    });

    const [yesterday, today] = buildToday([agent]);

    expect(yesterday).toMatchObject({
      openedPullRequestCount: 1,
      mergedPullRequestCount: 0,
    });
    expect(today).toMatchObject({
      openedPullRequestCount: 0,
      mergedPullRequestCount: 1,
    });
  });

  it("まだマージされていない PR は、マージ数に数えない", () => {
    const agent = createAgent({
      runsNewestFirst: [],
      branches: [
        createBranch({
          pullRequest: createPullRequest({
            createdAt: "2026-11-14T01:00:00.000Z",
            mergedAt: null,
          }),
        }),
      ],
    });

    const [, today] = buildToday([agent]);

    expect(today).toMatchObject({
      openedPullRequestCount: 1,
      mergedPullRequestCount: 0,
    });
  });

  it("同じコミットと同じ PR が複数のエージェントに紐づいていても、1 件として数える", () => {
    const branch = createBranch({
      pullRequest: createPullRequest({
        state: "MERGED",
        createdAt: "2026-11-14T01:00:00.000Z",
        mergedAt: "2026-11-14T02:00:00.000Z",
      }),
      nonMergeCommits: [
        { oid: "same", committedAt: "2026-11-14T01:00:00.000Z" },
      ],
    });
    const agents = [
      createAgent({ id: "agent-1", runsNewestFirst: [], branches: [branch] }),
      createAgent({ id: "agent-2", runsNewestFirst: [], branches: [branch] }),
    ];

    const [, today] = buildToday(agents);

    expect(today).toMatchObject({
      commitCount: 1,
      openedPullRequestCount: 1,
      mergedPullRequestCount: 1,
    });
  });

  it("同じ PR が表記の違う URL で届いても、1 件として数える", () => {
    const pullRequest = createPullRequest({
      state: "MERGED",
      createdAt: "2026-11-14T01:00:00.000Z",
      mergedAt: "2026-11-14T02:00:00.000Z",
    });
    const agents = [
      "https://github.com/example-org/example-app/pull/1",
      "https://github.com/Example-Org/Example-App/pull/1",
      "https://github.com/example-org/example-app/pull/1/files",
    ].map((prUrl, index) =>
      createAgent({
        id: `agent-${index}`,
        runsNewestFirst: [],
        branches: [createBranch({ prUrl, pullRequest })],
      }),
    );

    const [, today] = buildToday(agents);

    expect(today).toMatchObject({
      openedPullRequestCount: 1,
      mergedPullRequestCount: 1,
    });
  });

  it("番号の違う PR と、リポジトリの違う同じ番号の PR は、別の PR として数える", () => {
    const pullRequest = createPullRequest({
      createdAt: "2026-11-14T01:00:00.000Z",
    });
    const agents = [
      "https://github.com/example-org/example-app/pull/1",
      "https://github.com/example-org/example-app/pull/2",
      "https://github.com/example-org/other-app/pull/1",
      "https://gitlab.com/example-org/example-app/-/merge_requests/1",
    ].map((prUrl, index) =>
      createAgent({
        id: `agent-${index}`,
        runsNewestFirst: [],
        branches: [createBranch({ prUrl, pullRequest })],
      }),
    );

    const [, today] = buildToday(agents);

    expect(today?.openedPullRequestCount).toBe(4);
  });

  it("run は開始した日に数える", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({ id: "run-2", createdAt: "2026-11-14T02:00:00.000Z" }),
        createRun({ id: "run-1", createdAt: JUST_BEFORE_TODAY_UTC }),
      ],
    });

    const [yesterday, today] = buildToday([agent]);

    expect(yesterday?.startedRunCount).toBe(1);
    expect(today?.startedRunCount).toBe(1);
  });

  it("GitHub に接続できていないときは、コミット数と PR 数を数えられないものとして扱い、run の数だけを返す", () => {
    const agent = createAgent({
      runsNewestFirst: [createRun({ createdAt: "2026-11-14T02:00:00.000Z" })],
      branches: [
        createBranch({
          pullRequest: null,
          nonMergeCommits: null,
        }),
      ],
    });

    const [today] = buildDailyOutputsOldestFirst({
      agents: [agent],
      now: NOW,
      dayCount: 1,
      isGithubConnected: false,
    });

    expect(today).toEqual({
      dayStart: new Date(TODAY_START_UTC),
      commitCount: null,
      openedPullRequestCount: null,
      mergedPullRequestCount: null,
      startedRunCount: 1,
    });
  });

  it("GitHub に接続できていても、コミットを取得できなかったブランチは 0 件として扱う", () => {
    const agent = createAgent({
      runsNewestFirst: [],
      branches: [createBranch({ pullRequest: null, nonMergeCommits: null })],
    });

    const [, today] = buildToday([agent]);

    expect(today?.commitCount).toBe(0);
  });
});
