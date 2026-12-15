import { describe, expect, it, vi } from "vitest";
import {
  buildParameterizedActivityQuery,
  fetchGithubActivity,
  GithubApiError,
  type GithubLookup,
} from "../github-api";

const PULL_REQUEST_LOOKUP: GithubLookup = {
  kind: "pull_request",
  owner: "example-org",
  repo: "example-app",
  number: 12,
};
const BRANCH_LOOKUP: GithubLookup = {
  kind: "branch",
  owner: "example-org",
  repo: "example-app",
  branch: "cursor/change-a1b2",
};

const createCommit = (oid: string, parentCount = 1) => ({
  oid,
  committedDate: "2026-11-14T01:00:00Z",
  parents: { totalCount: parentCount },
});

const createPullRequestItem = (overrides: Record<string, unknown> = {}) => ({
  pullRequest: {
    number: 12,
    title: "CSV エクスポートを追加",
    state: "MERGED",
    isDraft: false,
    createdAt: "2026-11-14T00:30:00Z",
    mergedAt: "2026-11-14T02:00:00Z",
    additions: 120,
    deletions: 8,
    commits: { nodes: [{ commit: createCommit("aaa") }] },
    ...overrides,
  },
});

const createFetch = (...responses: (Response | Error)[]) => {
  const queue = [...responses];
  return vi.fn(async (_url: string, _init: RequestInit) => {
    const response = queue.shift();
    if (!response) throw new Error("想定より多く呼び出された");
    if (response instanceof Error) throw response;
    return response;
  });
};

const fetchActivity = (
  fetchFn: ReturnType<typeof createFetch>,
  lookups: GithubLookup[],
) =>
  fetchGithubActivity({
    token: "test-token",
    lookups,
    fetchFn: fetchFn as unknown as typeof fetch,
  });

const catchKind = async (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => "resolved",
    (error: unknown) =>
      error instanceof GithubApiError ? error.kind : "unexpected",
  );

describe("buildParameterizedActivityQuery", () => {
  it("リポジトリ名・PR 番号・ブランチ名をクエリ本文に書かず、変数として渡す", () => {
    const { query, variables } = buildParameterizedActivityQuery([
      PULL_REQUEST_LOOKUP,
      { ...BRANCH_LOOKUP, branch: 'x") { id } evil: repository(name: "y' },
    ]);

    expect(variables).toEqual({
      owner0: "example-org",
      repo0: "example-app",
      number0: 12,
      owner1: "example-org",
      repo1: "example-app",
      head1: 'x") { id } evil: repository(name: "y',
    });
    expect(query).not.toContain("example-org");
    expect(query).not.toContain("evil");
    expect(query).toContain(
      "query AgentBoardActivity($owner0: String!, $repo0: String!, $number0: Int!, $owner1: String!, $repo1: String!, $head1: String!)",
    );
    expect(query).toContain(
      "item0: repository(owner: $owner0, name: $repo0) { pullRequest(number: $number0)",
    );
    expect(query).toContain(
      "item1: repository(owner: $owner1, name: $repo1) { defaultBranchRef { compare(headRef: $head1)",
    );
  });

  it("PR もブランチも、コミットは新しい側から 100 件を問い合わせる", () => {
    const { query } = buildParameterizedActivityQuery([
      PULL_REQUEST_LOOKUP,
      BRANCH_LOOKUP,
    ]);

    expect(query).toContain(
      "pullRequest(number: $number0) { number title state isDraft createdAt mergedAt additions deletions commits(last: 100)",
    );
    expect(query).toContain("compare(headRef: $head1) { commits(last: 100)");
    expect(query).not.toContain("commits(first:");
  });
});

describe("fetchGithubActivity", () => {
  it("PR の状態とコミットを取得し、トークンを認証ヘッダーで送る", async () => {
    const fetchFn = createFetch(
      Response.json({ data: { item0: createPullRequestItem() } }),
    );

    const results = await fetchActivity(fetchFn, [PULL_REQUEST_LOOKUP]);

    expect(results).toEqual([
      {
        pullRequest: {
          number: 12,
          title: "CSV エクスポートを追加",
          state: "MERGED",
          isDraft: false,
          createdAt: "2026-11-14T00:30:00Z",
          mergedAt: "2026-11-14T02:00:00Z",
          additions: 120,
          deletions: 8,
        },
        nonMergeCommits: [{ oid: "aaa", committedAt: "2026-11-14T01:00:00Z" }],
      },
    ]);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://api.github.com/graphql");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer test-token",
    });
    expect(JSON.parse(String(init?.body))).toEqual(
      buildParameterizedActivityQuery([PULL_REQUEST_LOOKUP]),
    );
  });

  it("PR のないブランチは、デフォルトブランチとの差分をコミットとして返す", async () => {
    const fetchFn = createFetch(
      Response.json({
        data: {
          item0: {
            defaultBranchRef: {
              compare: {
                commits: { nodes: [createCommit("bbb"), createCommit("ccc")] },
              },
            },
          },
        },
      }),
    );

    const results = await fetchActivity(fetchFn, [BRANCH_LOOKUP]);

    expect(results).toEqual([
      {
        pullRequest: null,
        nonMergeCommits: [
          { oid: "bbb", committedAt: "2026-11-14T01:00:00Z" },
          { oid: "ccc", committedAt: "2026-11-14T01:00:00Z" },
        ],
      },
    ]);
  });

  it("マージコミットはコミットに含めない", async () => {
    const fetchFn = createFetch(
      Response.json({
        data: {
          item0: createPullRequestItem({
            commits: {
              nodes: [
                { commit: createCommit("normal", 1) },
                { commit: createCommit("merge", 2) },
                { commit: createCommit("root", 0) },
              ],
            },
          }),
        },
      }),
    );

    const [result] = await fetchActivity(fetchFn, [PULL_REQUEST_LOOKUP]);

    expect(result?.nonMergeCommits?.map((commit) => commit.oid)).toEqual([
      "normal",
      "root",
    ]);
  });

  it.each([
    ["リポジトリを読めない", null],
    ["PR が存在しない", { pullRequest: null }],
    ["想定と違う形の応答が返った", { pullRequest: { number: "12" } }],
  ])(
    "%sときは、その PR だけを取得できなかったものとして扱う",
    async (_label, item) => {
      const fetchFn = createFetch(
        Response.json({
          data: { item0: item, item1: createPullRequestItem() },
          errors: [{ type: "NOT_FOUND", path: ["item0"] }],
        }),
      );

      const results = await fetchActivity(fetchFn, [
        { ...PULL_REQUEST_LOOKUP, number: 999 },
        PULL_REQUEST_LOOKUP,
      ]);

      expect(results[0]).toEqual({ pullRequest: null, nonMergeCommits: null });
      expect(results[1]?.pullRequest?.number).toBe(12);
    },
  );

  it.each([
    ["リポジトリを読めない", null],
    ["デフォルトブランチがない", { defaultBranchRef: null }],
    ["ブランチが削除されている", { defaultBranchRef: { compare: null } }],
  ])(
    "%sときは、そのブランチのコミットを取得できなかったものとして扱う",
    async (_label, item) => {
      const fetchFn = createFetch(Response.json({ data: { item0: item } }));

      const results = await fetchActivity(fetchFn, [BRANCH_LOOKUP]);

      expect(results).toEqual([{ pullRequest: null, nonMergeCommits: null }]);
    },
  );

  it("問い合わせが 20 件を超えるときは、複数回に分けて取得し、渡した順に結果を返す", async () => {
    const lookups = Array.from(
      { length: 21 },
      (_, index): GithubLookup => ({
        ...PULL_REQUEST_LOOKUP,
        number: index + 1,
      }),
    );
    const firstChunk = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [
        `item${index}`,
        createPullRequestItem({ number: index + 1 }),
      ]),
    );
    const fetchFn = createFetch(
      Response.json({ data: firstChunk }),
      Response.json({ data: { item0: createPullRequestItem({ number: 21 }) } }),
    );

    const results = await fetchActivity(fetchFn, lookups);

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(results.map((result) => result.pullRequest?.number)).toEqual(
      lookups.map((lookup) =>
        lookup.kind === "pull_request" ? lookup.number : null,
      ),
    );
  });

  it("問い合わせるものがなければ、GitHub を呼ばない", async () => {
    const fetchFn = createFetch();

    await expect(fetchActivity(fetchFn, [])).resolves.toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    ["トークンが無効", new Response("", { status: 401 }), "unauthorized"],
    [
      "レート制限に達した（429）",
      new Response("", { status: 429 }),
      "rate_limited",
    ],
    [
      "レート制限の残りが 0 で拒否された",
      new Response("", {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      }),
      "rate_limited",
    ],
    [
      "レート制限以外の理由で拒否された",
      new Response("", { status: 403 }),
      "unavailable",
    ],
    ["GitHub 側の障害", new Response("", { status: 502 }), "unavailable"],
    ["JSON でない応答が返った", new Response("<html></html>"), "unavailable"],
    [
      "レート制限に達してデータが返らなかった",
      Response.json({ errors: [{ type: "RATE_LIMITED" }] }),
      "rate_limited",
    ],
    [
      "それ以外の理由でデータが返らなかった",
      Response.json({
        data: null,
        errors: [{ message: "Something went wrong" }],
      }),
      "unavailable",
    ],
    ["通信できなかった", new TypeError("fetch failed"), "unavailable"],
  ])(
    "%sときは、その種類を呼び出し元に伝える",
    async (_label, response, kind) => {
      const fetchFn = createFetch(response);

      await expect(
        catchKind(fetchActivity(fetchFn, [PULL_REQUEST_LOOKUP])),
      ).resolves.toBe(kind);
    },
  );
});
