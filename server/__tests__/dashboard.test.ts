import { describe, expect, it, vi } from "vitest";
import {
  type CursorAgent,
  type CursorAgentPage,
  type CursorApiClient,
  CursorApiError,
  type CursorRun,
} from "../cursor-api";
import {
  buildDashboard,
  type MergedPullRequestCache,
  type RunsCache,
} from "../dashboard";

const NOW = new Date("2026-11-14T03:00:00.000Z");
const WINDOW_START = "2026-11-07T03:00:00.000Z";
const JUST_BEFORE_WINDOW = "2026-11-07T02:59:59.999Z";

const createAgent = (overrides: Partial<CursorAgent> = {}): CursorAgent => ({
  id: "bc-1",
  name: "エージェント",
  status: "IDLE",
  url: "https://cursor.com/agents/bc-1",
  createdAt: "2026-11-13T00:00:00.000Z",
  updatedAt: "2026-11-14T01:00:00.000Z",
  latestRunId: "run-1",
  ...overrides,
});

const createRun = (overrides: Partial<CursorRun> = {}): CursorRun => ({
  id: "run-1",
  status: "FINISHED",
  createdAt: "2026-11-14T00:30:00.000Z",
  updatedAt: "2026-11-14T01:00:00.000Z",
  branches: [],
  ...overrides,
});

interface Setup {
  pages?: CursorAgentPage[];
  runsByAgentId?: Record<string, CursorRun[] | CursorApiError>;
  githubToken?: string | null;
  githubResponse?: Response;
  runsCache?: RunsCache;
  mergedPullRequestCache?: MergedPullRequestCache;
  now?: Date;
}

const setup = ({
  pages = [{ items: [createAgent()], nextCursor: null }],
  runsByAgentId = {},
  githubToken = null,
  githubResponse,
  runsCache = new Map(),
  mergedPullRequestCache = new Map(),
  now = NOW,
}: Setup = {}) => {
  const queue = [...pages];
  const cursorApi = {
    listAgents: vi.fn(async (_input: { cursor: string | null }) => {
      const page = queue.shift();
      if (!page) throw new Error("想定より多くページを取得した");
      return page;
    }),
    listRunsNewestFirst: vi.fn(async ({ agentId }: { agentId: string }) => {
      const runs = runsByAgentId[agentId] ?? [createRun()];
      if (runs instanceof CursorApiError) throw runs;
      return runs;
    }),
    getRun: vi.fn(),
  } satisfies CursorApiClient;
  const fetchFn = vi.fn(async (_url: string, _init: RequestInit) => {
    if (!githubResponse) throw new Error("GitHub を呼ぶ想定ではない");
    return githubResponse.clone();
  });

  const build = () =>
    buildDashboard({
      cursorApi,
      githubToken,
      now,
      runsCache,
      mergedPullRequestCache,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
  return { build, cursorApi, fetchFn, runsCache };
};

const PR_BRANCH = {
  repoUrl: "github.com/example-org/example-app",
  branch: "cursor/change-a1b2",
  prUrl: "https://github.com/example-org/example-app/pull/12",
};

const createPullRequestResponse = (alias = "item0") =>
  Response.json({
    data: {
      [alias]: {
        pullRequest: {
          number: 12,
          title: "変更",
          state: "MERGED",
          isDraft: false,
          createdAt: "2026-11-14T00:40:00Z",
          mergedAt: "2026-11-14T02:00:00Z",
          additions: 30,
          deletions: 4,
          commits: {
            nodes: [
              {
                commit: {
                  oid: "aaa",
                  committedDate: "2026-11-14T00:35:00Z",
                  parents: { totalCount: 1 },
                },
              },
            ],
          },
        },
      },
    },
  });

describe("buildDashboard", () => {
  describe("対象にするエージェント", () => {
    it("直近 7 日間に更新されたエージェントを、run とあわせて返す", async () => {
      const { build } = setup();

      const dashboard = await build();

      expect(dashboard).toEqual({
        source: "live",
        generatedAt: NOW.toISOString(),
        windowDays: 7,
        agents: [
          {
            id: "bc-1",
            name: "エージェント",
            status: "IDLE",
            url: "https://cursor.com/agents/bc-1",
            createdAt: "2026-11-13T00:00:00.000Z",
            updatedAt: "2026-11-14T01:00:00.000Z",
            runsState: "loaded",
            runsNewestFirst: [
              {
                id: "run-1",
                status: "FINISHED",
                createdAt: "2026-11-14T00:30:00.000Z",
                updatedAt: "2026-11-14T01:00:00.000Z",
              },
            ],
            branches: [],
          },
        ],
        github: { state: "not_configured" },
        warnings: [],
      });
    });

    it("ちょうど 7 日前に更新されたエージェントは対象にし、それより前に更新されたエージェントは対象にしない", async () => {
      const { build, cursorApi } = setup({
        pages: [
          {
            items: [
              createAgent({ id: "on-boundary", updatedAt: WINDOW_START }),
              createAgent({ id: "too-old", updatedAt: JUST_BEFORE_WINDOW }),
            ],
            nextCursor: null,
          },
        ],
      });

      const dashboard = await build();

      expect(dashboard.agents.map((agent) => agent.id)).toEqual([
        "on-boundary",
      ]);
      expect(cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(1);
      expect(cursorApi.listRunsNewestFirst).toHaveBeenCalledWith({
        agentId: "on-boundary",
      });
    });

    it("いま動いているエージェントは、最後の更新が 7 日より前でも対象にする", async () => {
      const { build } = setup({
        pages: [
          {
            items: [
              createAgent({ status: "ACTIVE", updatedAt: JUST_BEFORE_WINDOW }),
            ],
            nextCursor: null,
          },
        ],
      });

      const dashboard = await build();

      expect(dashboard.agents).toHaveLength(1);
    });

    it("エージェントは更新が新しい順に返す", async () => {
      const { build } = setup({
        pages: [
          {
            items: [
              createAgent({
                id: "older",
                updatedAt: "2026-11-13T01:00:00.000Z",
              }),
              createAgent({
                id: "newer",
                updatedAt: "2026-11-14T02:00:00.000Z",
              }),
            ],
            nextCursor: null,
          },
        ],
      });

      const dashboard = await build();

      expect(dashboard.agents.map((agent) => agent.id)).toEqual([
        "newer",
        "older",
      ]);
    });

    it("一覧が複数ページに分かれているときは、続きのページも取得する", async () => {
      const { build, cursorApi } = setup({
        pages: [
          { items: [createAgent({ id: "bc-1" })], nextCursor: "bc-2" },
          { items: [createAgent({ id: "bc-2" })], nextCursor: null },
        ],
      });

      const dashboard = await build();

      expect(cursorApi.listAgents.mock.calls).toEqual([
        [{ cursor: null }],
        [{ cursor: "bc-2" }],
      ]);
      expect(dashboard.agents).toHaveLength(2);
      expect(dashboard.warnings).toEqual([]);
    });

    it("一覧が 3 ページを超えて続くときは、3 ページで打ち切り、一部だけを対象にしていると知らせる", async () => {
      const { build, cursorApi } = setup({
        pages: [
          { items: [createAgent({ id: "bc-1" })], nextCursor: "bc-2" },
          { items: [createAgent({ id: "bc-2" })], nextCursor: "bc-3" },
          { items: [createAgent({ id: "bc-3" })], nextCursor: "bc-4" },
        ],
      });

      const dashboard = await build();

      expect(cursorApi.listAgents).toHaveBeenCalledTimes(3);
      expect(dashboard.warnings).toEqual(["agent_list_truncated"]);
    });

    it("更新が新しい順に並んだページの末尾が 7 日より前なら、続きのページは取りに行かない", async () => {
      const { build, cursorApi } = setup({
        pages: [
          {
            items: [
              createAgent({ id: "recent" }),
              createAgent({ id: "too-old", updatedAt: JUST_BEFORE_WINDOW }),
            ],
            nextCursor: "bc-next",
          },
        ],
      });

      const dashboard = await build();

      expect(cursorApi.listAgents.mock.calls).toEqual([[{ cursor: null }]]);
      expect(dashboard.agents.map((agent) => agent.id)).toEqual(["recent"]);
      expect(dashboard.warnings).toEqual([]);
    });

    it("ページの末尾がちょうど 7 日前なら、続きのページも取得する", async () => {
      const { build, cursorApi } = setup({
        pages: [
          {
            items: [
              createAgent({ id: "recent" }),
              createAgent({ id: "on-boundary", updatedAt: WINDOW_START }),
            ],
            nextCursor: "bc-next",
          },
          {
            items: [
              createAgent({ id: "too-old", updatedAt: JUST_BEFORE_WINDOW }),
            ],
            nextCursor: null,
          },
        ],
      });

      const dashboard = await build();

      expect(cursorApi.listAgents).toHaveBeenCalledTimes(2);
      expect(dashboard.agents.map((agent) => agent.id)).toEqual([
        "recent",
        "on-boundary",
      ]);
    });

    it("ページが更新の新しい順に並んでいないときは、末尾が古くても続きのページを取得する", async () => {
      const { build, cursorApi } = setup({
        pages: [
          {
            items: [
              createAgent({ id: "too-old", updatedAt: JUST_BEFORE_WINDOW }),
              createAgent({ id: "recent" }),
              createAgent({
                id: "older-still",
                updatedAt: "2026-11-01T00:00:00.000Z",
              }),
            ],
            nextCursor: "bc-next",
          },
          {
            items: [
              createAgent({
                id: "recent-on-next-page",
                updatedAt: "2026-11-14T02:00:00.000Z",
              }),
            ],
            nextCursor: null,
          },
        ],
      });

      const dashboard = await build();

      expect(cursorApi.listAgents).toHaveBeenCalledTimes(2);
      expect(dashboard.agents.map((agent) => agent.id)).toEqual([
        "recent-on-next-page",
        "recent",
      ]);
    });

    it("対象が 60 件を超えるときは、動いているエージェントと更新が新しいエージェントを優先して run を取得する", async () => {
      const idleAgents = Array.from({ length: 60 }, (_, index) => {
        const minutesSinceUpdate = index + 1;
        return createAgent({
          id: `idle-${index}`,
          updatedAt: new Date(
            NOW.getTime() - minutesSinceUpdate * 60_000,
          ).toISOString(),
        });
      });
      const activeAgent = createAgent({
        id: "active",
        status: "ACTIVE",
        updatedAt: JUST_BEFORE_WINDOW,
      });
      const { build, cursorApi } = setup({
        pages: [{ items: [...idleAgents, activeAgent], nextCursor: null }],
      });

      const dashboard = await build();

      const skipped = dashboard.agents.filter(
        (agent) => agent.runsState === "skipped_by_agent_limit",
      );
      expect(cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(60);
      expect(skipped.map((agent) => agent.id)).toEqual(["idle-59"]);
      expect(skipped[0]).toMatchObject({ runsNewestFirst: [], branches: [] });
      expect(dashboard.warnings).toEqual(["agent_details_capped"]);
    });
  });

  describe("安全でない URL", () => {
    it("https でないリンクは、エージェントのリンクとしても PR のリンクとしても返さない", async () => {
      const { build } = setup({
        pages: [
          {
            items: [createAgent({ url: "javascript:alert(1)" })],
            nextCursor: null,
          },
        ],
        runsByAgentId: {
          "bc-1": [
            createRun({
              branches: [{ ...PR_BRANCH, prUrl: "javascript:alert(1)" }],
            }),
          ],
        },
      });

      const [agent] = (await build()).agents;

      expect(agent?.url).toBeNull();
      expect(agent?.branches[0]?.prUrl).toBeNull();
    });
  });

  describe("run の取得の節約", () => {
    it("止まっているエージェントに変化がなければ、前回取得した run を使い回す", async () => {
      const runsCache: RunsCache = new Map();
      const first = setup({ runsCache });
      await first.build();
      const second = setup({ runsCache });

      const dashboard = await second.build();

      expect(first.cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(1);
      expect(second.cursorApi.listRunsNewestFirst).not.toHaveBeenCalled();
      expect(dashboard.agents[0]).toMatchObject({
        runsState: "loaded",
        runsNewestFirst: [{ id: "run-1" }],
      });
    });

    it.each([
      [
        "エージェントが更新された",
        createAgent({ updatedAt: "2026-11-14T02:00:00.000Z" }),
        NOW,
      ],
      ["新しい run が始まった", createAgent({ latestRunId: "run-2" }), NOW],
      ["エージェントが動いている", createAgent({ status: "ACTIVE" }), NOW],
      [
        "前回の取得から 24 時間たった",
        createAgent(),
        new Date(NOW.getTime() + 24 * 60 * 60_000),
      ],
    ])("%sときは、run を取得し直す", async (_label, agent, now) => {
      const runsCache: RunsCache = new Map();
      await setup({ runsCache }).build();
      const second = setup({
        runsCache,
        now,
        pages: [{ items: [agent], nextCursor: null }],
      });

      await second.build();

      expect(second.cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(1);
    });

    it("前回の取得から 24 時間たつ直前までは、run を使い回す", async () => {
      const runsCache: RunsCache = new Map();
      await setup({ runsCache }).build();
      const second = setup({
        runsCache,
        now: new Date(NOW.getTime() + 24 * 60 * 60_000 - 1),
      });

      await second.build();

      expect(second.cursorApi.listRunsNewestFirst).not.toHaveBeenCalled();
    });

    it("実行中のまま覚えた run は、エージェントの更新日時が同じでも取得し直す", async () => {
      const runsCache: RunsCache = new Map();
      await setup({
        runsCache,
        runsByAgentId: { "bc-1": [createRun({ status: "RUNNING" })] },
      }).build();
      const second = setup({ runsCache });

      const dashboard = await second.build();

      expect(second.cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(1);
      expect(dashboard.agents[0]?.runsNewestFirst[0]?.status).toBe("FINISHED");
    });

    it("対象から外れたエージェントの run は、覚えておかない", async () => {
      const runsCache: RunsCache = new Map();
      await setup({ runsCache }).build();

      await setup({
        runsCache,
        pages: [{ items: [createAgent({ id: "bc-2" })], nextCursor: null }],
      }).build();

      expect([...runsCache.keys()]).toEqual(["bc-2"]);
    });
  });

  describe("Cursor API の失敗", () => {
    it("API キーが拒否されたときは、ダッシュボード全体を失敗として呼び出し元に伝える", async () => {
      const { build } = setup({
        runsByAgentId: { "bc-1": new CursorApiError("unauthorized") },
      });

      await expect(build()).rejects.toMatchObject({ kind: "unauthorized" });
    });

    it("レート制限に達したときは、取得できたぶんだけを返し、残りは取得できていないと知らせる", async () => {
      const agents = Array.from({ length: 6 }, (_, index) =>
        createAgent({
          id: `bc-${index}`,
          updatedAt: new Date(NOW.getTime() - index * 60_000).toISOString(),
        }),
      );
      const { build, cursorApi } = setup({
        pages: [{ items: agents, nextCursor: null }],
        runsByAgentId: { "bc-0": new CursorApiError("rate_limited") },
      });

      const dashboard = await build();

      const states = Object.fromEntries(
        dashboard.agents.map((agent) => [agent.id, agent.runsState]),
      );
      const requestsStartedBeforeRateLimit = 4;
      expect(cursorApi.listRunsNewestFirst).toHaveBeenCalledTimes(
        requestsStartedBeforeRateLimit,
      );
      expect(states).toEqual({
        "bc-0": "rate_limited",
        "bc-1": "loaded",
        "bc-2": "loaded",
        "bc-3": "loaded",
        "bc-4": "rate_limited",
        "bc-5": "rate_limited",
      });
      expect(dashboard.warnings).toEqual(["cursor_rate_limited"]);
    });

    it("レート制限で取得できなかったエージェントは、前回取得した run があればそれを表示する", async () => {
      const runsCache: RunsCache = new Map();
      await setup({ runsCache }).build();
      const second = setup({
        runsCache,
        pages: [
          { items: [createAgent({ latestRunId: "run-2" })], nextCursor: null },
        ],
        runsByAgentId: { "bc-1": new CursorApiError("rate_limited") },
      });

      const [agent] = (await second.build()).agents;

      expect(agent).toMatchObject({
        runsState: "rate_limited",
        runsNewestFirst: [{ id: "run-1" }],
      });
    });

    it.each([
      ["エージェントが見つからない", new CursorApiError("not_found")],
      ["Cursor 側の障害", new CursorApiError("unavailable")],
    ])(
      "1 件の run の取得が%sで失敗しても、ほかのエージェントは返す",
      async (_label, error) => {
        const { build } = setup({
          pages: [
            {
              items: [
                createAgent({
                  id: "broken",
                  updatedAt: "2026-11-14T02:00:00.000Z",
                }),
                createAgent({ id: "healthy" }),
              ],
              nextCursor: null,
            },
          ],
          runsByAgentId: { broken: error },
        });

        const dashboard = await build();

        expect(
          dashboard.agents.map((agent) => [agent.id, agent.runsState]),
        ).toEqual([
          ["broken", "failed"],
          ["healthy", "loaded"],
        ]);
        expect(dashboard.warnings).toEqual(["agent_details_failed"]);
      },
    );
  });

  describe("GitHub の情報", () => {
    it("トークンが未設定のときは、GitHub を呼ばず、PR の状態を取得できていないものとして返す", async () => {
      const { build, fetchFn } = setup({
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      });

      const dashboard = await build();

      expect(fetchFn).not.toHaveBeenCalled();
      expect(dashboard.github).toEqual({ state: "not_configured" });
      expect(dashboard.agents[0]?.branches).toEqual([
        { ...PR_BRANCH, pullRequest: null, nonMergeCommits: null },
      ]);
    });

    it("トークンがあるときは、最新の run に載っている PR の状態とコミットを付けて返す", async () => {
      const { build } = setup({
        githubToken: "test-token",
        githubResponse: createPullRequestResponse(),
        runsByAgentId: {
          "bc-1": [
            createRun({ id: "run-2", branches: [PR_BRANCH] }),
            createRun({ id: "run-1", branches: [] }),
          ],
        },
      });

      const dashboard = await build();

      expect(dashboard.github).toEqual({ state: "connected" });
      expect(dashboard.agents[0]?.branches).toEqual([
        {
          ...PR_BRANCH,
          pullRequest: {
            number: 12,
            title: "変更",
            state: "MERGED",
            isDraft: false,
            createdAt: "2026-11-14T00:40:00Z",
            mergedAt: "2026-11-14T02:00:00Z",
            additions: 30,
            deletions: 4,
          },
          nonMergeCommits: [
            { oid: "aaa", committedAt: "2026-11-14T00:35:00Z" },
          ],
        },
      ]);
    });

    it("同じ PR が複数のエージェントに載っていても、GitHub には 1 回だけ問い合わせる", async () => {
      const { build, fetchFn } = setup({
        githubToken: "test-token",
        githubResponse: createPullRequestResponse(),
        pages: [
          {
            items: [createAgent({ id: "bc-1" }), createAgent({ id: "bc-2" })],
            nextCursor: null,
          },
        ],
        runsByAgentId: {
          "bc-1": [createRun({ branches: [PR_BRANCH] })],
          "bc-2": [
            createRun({
              branches: [
                {
                  ...PR_BRANCH,
                  prUrl: "https://github.com/Example-Org/example-app/pull/12",
                },
              ],
            }),
          ],
        },
      });

      const dashboard = await build();

      const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1].body));
      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(Object.keys(body.variables)).toEqual([
        "owner0",
        "repo0",
        "number0",
      ]);
      expect(
        dashboard.agents.map((agent) => agent.branches[0]?.pullRequest?.number),
      ).toEqual([12, 12]);
    });

    it("PR のないブランチは、ブランチのコミットを問い合わせる", async () => {
      const branch = { ...PR_BRANCH, prUrl: null };
      const { build, fetchFn } = setup({
        githubToken: "test-token",
        githubResponse: Response.json({
          data: {
            item0: {
              defaultBranchRef: {
                compare: {
                  commits: {
                    nodes: [
                      {
                        oid: "bbb",
                        committedDate: "2026-11-14T00:50:00Z",
                        parents: { totalCount: 1 },
                      },
                    ],
                  },
                },
              },
            },
          },
        }),
        runsByAgentId: { "bc-1": [createRun({ branches: [branch] })] },
      });

      const dashboard = await build();

      const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1].body));
      expect(body.variables).toEqual({
        owner0: "example-org",
        repo0: "example-app",
        head0: "cursor/change-a1b2",
      });
      expect(dashboard.agents[0]?.branches).toEqual([
        {
          ...branch,
          pullRequest: null,
          nonMergeCommits: [
            { oid: "bbb", committedAt: "2026-11-14T00:50:00Z" },
          ],
        },
      ]);
    });

    it.each([
      [
        "GitHub 以外のリポジトリ",
        { repoUrl: "gitlab.com/a/b", branch: "x", prUrl: null },
      ],
      [
        "GitHub 以外の PR",
        {
          repoUrl: "gitlab.com/a/b",
          branch: "x",
          prUrl: "https://gitlab.com/a/b/-/merge_requests/1",
        },
      ],
      [
        "ブランチ名のない記録",
        { repoUrl: "github.com/a/b", branch: null, prUrl: null },
      ],
    ])("%sは、GitHub に問い合わせない", async (_label, branch) => {
      const { build, fetchFn } = setup({
        githubToken: "test-token",
        runsByAgentId: { "bc-1": [createRun({ branches: [branch] })] },
      });

      const dashboard = await build();

      expect(fetchFn).not.toHaveBeenCalled();
      expect(dashboard.github).toEqual({ state: "connected" });
      expect(dashboard.agents[0]?.branches).toEqual([
        { ...branch, pullRequest: null, nonMergeCommits: null },
      ]);
    });

    it("GitHub からの取得に失敗しても、エージェントの一覧は返し、失敗の種類を知らせる", async () => {
      const { build } = setup({
        githubToken: "test-token",
        githubResponse: new Response("", { status: 401 }),
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      });

      const dashboard = await build();

      expect(dashboard.github).toEqual({
        state: "error",
        reason: "unauthorized",
      });
      expect(dashboard.agents[0]?.branches[0]).toMatchObject({
        pullRequest: null,
        nonMergeCommits: null,
      });
    });

    it("一部の PR だけ取得できなかったときは、取得できたぶんを返し、数字が少なく出ている可能性を知らせる", async () => {
      const otherBranch = {
        repoUrl: "github.com/example-org/private-app",
        branch: "cursor/other-c3d4",
        prUrl: "https://github.com/example-org/private-app/pull/7",
      };
      const response = await createPullRequestResponse().json();
      const { build } = setup({
        githubToken: "test-token",
        githubResponse: Response.json({
          data: { ...response.data, item1: null },
          errors: [{ type: "NOT_FOUND", path: ["item1"] }],
        }),
        runsByAgentId: {
          "bc-1": [createRun({ branches: [PR_BRANCH, otherBranch] })],
        },
      });

      const dashboard = await build();

      expect(dashboard.github).toEqual({ state: "connected" });
      expect(dashboard.warnings).toEqual(["github_partially_loaded"]);
      expect(dashboard.agents[0]?.branches).toEqual([
        expect.objectContaining({
          pullRequest: expect.objectContaining({ number: 12 }),
        }),
        { ...otherBranch, pullRequest: null, nonMergeCommits: null },
      ]);
    });

    it("マージ済みの PR は変わらないので、次からは GitHub に問い合わせない", async () => {
      const mergedPullRequestCache: MergedPullRequestCache = new Map();
      const input = {
        githubToken: "test-token",
        mergedPullRequestCache,
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      };
      const firstDashboard = await setup({
        ...input,
        githubResponse: createPullRequestResponse(),
      }).build();
      const second = setup(input);

      const secondDashboard = await second.build();

      expect(second.fetchFn).not.toHaveBeenCalled();
      expect(secondDashboard).toEqual(firstDashboard);
    });

    it("オープンの PR は変わりうるので、毎回 GitHub に問い合わせる", async () => {
      const mergedPullRequestCache: MergedPullRequestCache = new Map();
      const response = await createPullRequestResponse().json();
      response.data.item0.pullRequest.state = "OPEN";
      const input = {
        githubToken: "test-token",
        mergedPullRequestCache,
        githubResponse: Response.json(response),
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      };
      await setup(input).build();
      const second = setup(input);

      await second.build();

      expect(second.fetchFn).toHaveBeenCalledTimes(1);
    });

    it("対象から外れたマージ済みの PR は、覚えておかない", async () => {
      const mergedPullRequestCache: MergedPullRequestCache = new Map();
      await setup({
        githubToken: "test-token",
        mergedPullRequestCache,
        githubResponse: createPullRequestResponse(),
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      }).build();
      expect(mergedPullRequestCache.size).toBe(1);

      await setup({
        githubToken: "test-token",
        mergedPullRequestCache,
      }).build();

      expect(mergedPullRequestCache.size).toBe(0);
    });

    it("すべての PR を取得できたときは、数字が少なく出ている可能性を知らせない", async () => {
      const { build } = setup({
        githubToken: "test-token",
        githubResponse: createPullRequestResponse(),
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      });

      const dashboard = await build();

      expect(dashboard.warnings).toEqual([]);
    });

    it("トークンで対象のリポジトリを 1 件も読めなかったときは、権限が足りないと知らせる", async () => {
      const { build } = setup({
        githubToken: "test-token",
        githubResponse: Response.json({
          data: { item0: null },
          errors: [{ type: "NOT_FOUND" }],
        }),
        runsByAgentId: { "bc-1": [createRun({ branches: [PR_BRANCH] })] },
      });

      const dashboard = await build();

      expect(dashboard.github).toEqual({
        state: "error",
        reason: "no_readable_repository",
      });
      expect(dashboard.warnings).toEqual([]);
    });
  });
});
