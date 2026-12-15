import { describe, expect, it, vi } from "vitest";
import { CursorApiError, createCursorApiClient } from "../cursor-api";

const createClient = (response: Response | Error) => {
  const fetchFn = vi.fn(async (_url: URL, _init: RequestInit) => {
    if (response instanceof Error) throw response;
    return response;
  });
  const client = createCursorApiClient({
    apiKey: "test-key",
    fetchFn: fetchFn as unknown as typeof fetch,
  });
  return { client, fetchFn };
};

const getRequest = (fetchFn: ReturnType<typeof createClient>["fetchFn"]) => {
  const [url, init] = fetchFn.mock.calls[0] ?? [];
  return { url: String(url), headers: init?.headers };
};

const catchKind = async (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => "resolved",
    (error: unknown) =>
      error instanceof CursorApiError ? error.kind : "unexpected",
  );

describe("createCursorApiClient", () => {
  describe("エージェント一覧", () => {
    it("アーカイブ済みを含むエージェントを 100 件ずつ取得し、API キーを認証ヘッダーで送る", async () => {
      const { client, fetchFn } = createClient(Response.json({ items: [] }));

      await client.listAgents({ cursor: null });

      expect(getRequest(fetchFn)).toEqual({
        url: "https://api.cursor.com/v1/agents?limit=100&includeArchived=true",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer test-key",
        },
      });
    });

    it("続きのページを取得するときは、前のページで受け取った位置を渡す", async () => {
      const { client, fetchFn } = createClient(Response.json({ items: [] }));

      await client.listAgents({ cursor: "bc-next" });

      expect(getRequest(fetchFn).url).toBe(
        "https://api.cursor.com/v1/agents?limit=100&includeArchived=true&cursor=bc-next",
      );
    });

    it("エージェントの情報と、続きのページの位置を返す", async () => {
      const { client } = createClient(
        Response.json({
          items: [
            {
              id: "bc-1",
              name: "README を追加",
              status: "ACTIVE",
              env: { type: "cloud" },
              url: "https://cursor.com/agents/bc-1",
              createdAt: "2026-04-13T18:30:00.000Z",
              updatedAt: "2026-04-13T18:45:00.000Z",
              latestRunId: "run-1",
            },
          ],
          nextCursor: "bc-2",
        }),
      );

      await expect(client.listAgents({ cursor: null })).resolves.toEqual({
        items: [
          {
            id: "bc-1",
            name: "README を追加",
            status: "ACTIVE",
            url: "https://cursor.com/agents/bc-1",
            createdAt: "2026-04-13T18:30:00.000Z",
            updatedAt: "2026-04-13T18:45:00.000Z",
            latestRunId: "run-1",
          },
        ],
        nextCursor: "bc-2",
      });
    });

    it("最後のページでは、続きがないものとして扱う", async () => {
      const { client } = createClient(Response.json({ items: [] }));

      const page = await client.listAgents({ cursor: null });

      expect(page.nextCursor).toBeNull();
    });

    it("省略できる項目が欠けたエージェントも読み取り、更新日時は作成日時で補う", async () => {
      const { client } = createClient(
        Response.json({
          items: [
            {
              id: "bc-1",
              status: "IDLE",
              createdAt: "2026-04-13T18:30:00.000Z",
            },
          ],
        }),
      );

      const page = await client.listAgents({ cursor: null });

      expect(page.items).toEqual([
        {
          id: "bc-1",
          name: "",
          status: "IDLE",
          url: null,
          createdAt: "2026-04-13T18:30:00.000Z",
          updatedAt: "2026-04-13T18:30:00.000Z",
          latestRunId: null,
        },
      ]);
    });

    it("時差つきで返された日時は、UTC の表記にそろえて返す", async () => {
      const { client } = createClient(
        Response.json({
          items: [
            {
              id: "bc-1",
              status: "IDLE",
              createdAt: "2026-04-14T03:30:00+09:00",
              updatedAt: "2026-04-13T18:45:00Z",
            },
          ],
        }),
      );

      const page = await client.listAgents({ cursor: null });

      expect(page.items[0]).toMatchObject({
        createdAt: "2026-04-13T18:30:00.000Z",
        updatedAt: "2026-04-13T18:45:00.000Z",
      });
    });

    it("ドキュメントにない状態のエージェントは、不明な状態として読み取る", async () => {
      const { client } = createClient(
        Response.json({
          items: [
            {
              id: "bc-1",
              status: "PAUSED",
              createdAt: "2026-04-13T18:30:00.000Z",
            },
          ],
        }),
      );

      const page = await client.listAgents({ cursor: null });

      expect(page.items[0]?.status).toBe("UNKNOWN");
    });
  });

  describe("run 一覧", () => {
    it("エージェントの直近 20 件の run と、push 済みのブランチを返す", async () => {
      const { client, fetchFn } = createClient(
        Response.json({
          items: [
            {
              id: "run-2",
              agentId: "bc-1",
              status: "RUNNING",
              createdAt: "2026-04-13T18:50:00.000Z",
              updatedAt: "2026-04-13T18:51:00.000Z",
              git: {
                branches: [
                  {
                    repoUrl: "github.com/your-org/your-repo",
                    branch: "cursor/add-readme-a1b2",
                    prUrl: "https://github.com/your-org/your-repo/pull/123",
                  },
                  { repoUrl: "github.com/your-org/other-repo" },
                ],
              },
            },
            {
              id: "run-1",
              agentId: "bc-1",
              status: "SOMETHING_NEW",
              createdAt: "2026-04-13T18:30:00.000Z",
            },
          ],
        }),
      );

      const runs = await client.listRunsNewestFirst({ agentId: "bc-1" });

      expect(getRequest(fetchFn).url).toBe(
        "https://api.cursor.com/v1/agents/bc-1/runs?limit=20",
      );
      expect(runs).toEqual([
        {
          id: "run-2",
          status: "RUNNING",
          createdAt: "2026-04-13T18:50:00.000Z",
          updatedAt: "2026-04-13T18:51:00.000Z",
          branches: [
            {
              repoUrl: "github.com/your-org/your-repo",
              branch: "cursor/add-readme-a1b2",
              prUrl: "https://github.com/your-org/your-repo/pull/123",
            },
            {
              repoUrl: "github.com/your-org/other-repo",
              branch: null,
              prUrl: null,
            },
          ],
        },
        {
          id: "run-1",
          status: "UNKNOWN",
          createdAt: "2026-04-13T18:30:00.000Z",
          updatedAt: "2026-04-13T18:30:00.000Z",
          branches: [],
        },
      ]);
    });
  });

  describe("run 一覧の並び", () => {
    const OLDEST_INSTANT_BUT_LATEST_AS_STRING = "2026-04-14T03:30:00.000+09:00";

    it("応答の並びにかかわらず、開始が新しい順に並べて返す", async () => {
      const { client } = createClient(
        Response.json({
          items: [
            {
              id: "middle",
              status: "FINISHED",
              createdAt: "2026-04-13T18:40:00.000Z",
            },
            {
              id: "oldest",
              status: "FINISHED",
              createdAt: OLDEST_INSTANT_BUT_LATEST_AS_STRING,
            },
            {
              id: "newest",
              status: "RUNNING",
              createdAt: "2026-04-13T18:50:00.000Z",
            },
          ],
        }),
      );

      const runs = await client.listRunsNewestFirst({ agentId: "bc-1" });

      expect(runs.map((run) => run.id)).toEqual(["newest", "middle", "oldest"]);
    });
  });

  describe("run の詳細", () => {
    it("終了した run の所要時間と最終返信を返す", async () => {
      const { client, fetchFn } = createClient(
        Response.json({
          id: "run-1",
          agentId: "bc-1",
          status: "FINISHED",
          createdAt: "2026-04-13T18:30:00.000Z",
          updatedAt: "2026-04-13T18:45:00.000Z",
          durationMs: 12357,
          result: "README を追加しました。",
        }),
      );

      const run = await client.getRun({ agentId: "bc-1", runId: "run-1" });

      expect(getRequest(fetchFn).url).toBe(
        "https://api.cursor.com/v1/agents/bc-1/runs/run-1",
      );
      expect(run).toEqual({
        id: "run-1",
        status: "FINISHED",
        createdAt: "2026-04-13T18:30:00.000Z",
        updatedAt: "2026-04-13T18:45:00.000Z",
        branches: [],
        durationMs: 12357,
        result: "README を追加しました。",
      });
    });

    it("実行中の run は、所要時間と最終返信がまだないものとして返す", async () => {
      const { client } = createClient(
        Response.json({
          id: "run-1",
          status: "RUNNING",
          createdAt: "2026-04-13T18:30:00.000Z",
          updatedAt: "2026-04-13T18:31:00.000Z",
        }),
      );

      const run = await client.getRun({ agentId: "bc-1", runId: "run-1" });

      expect(run).toMatchObject({ durationMs: null, result: null });
    });

    it("ID に区切り文字が含まれていても、別の API として解釈されないようにする", async () => {
      const { client, fetchFn } = createClient(
        Response.json({
          id: "run-1",
          status: "FINISHED",
          createdAt: "2026-04-13T18:30:00.000Z",
        }),
      );

      await client.getRun({ agentId: "../me", runId: "a/b?c" });

      expect(getRequest(fetchFn).url).toBe(
        "https://api.cursor.com/v1/agents/..%2Fme/runs/a%2Fb%3Fc",
      );
    });
  });

  describe("失敗の扱い", () => {
    it.each([
      ["API キーが無効", 401, "unauthorized"],
      ["API キーに権限がない", 403, "unauthorized"],
      ["対象が存在しない", 404, "not_found"],
      ["レート制限に達した", 429, "rate_limited"],
      ["Cursor 側の障害", 500, "unavailable"],
    ])(
      "%sときは、その種類を呼び出し元に伝える",
      async (_label, httpStatus, kind) => {
        const { client } = createClient(
          Response.json({ error: "x" }, { status: httpStatus }),
        );

        await expect(
          catchKind(client.listAgents({ cursor: null })),
        ).resolves.toBe(kind);
      },
    );

    it("通信できなかったときは、取得できなかったものとして伝える", async () => {
      const { client } = createClient(new TypeError("fetch failed"));

      await expect(
        catchKind(client.listRunsNewestFirst({ agentId: "bc-1" })),
      ).resolves.toBe("unavailable");
    });

    it.each([
      ["JSON でない", new Response("<html></html>")],
      ["必須の項目が欠けている", Response.json({ items: [{ name: "x" }] })],
      [
        "日時として読めない値が入っている",
        Response.json({
          items: [{ id: "bc-1", status: "IDLE", createdAt: "いつか" }],
        }),
      ],
    ])(
      "応答が%sときは、取得できなかったものとして伝える",
      async (_label, response) => {
        const { client } = createClient(response);

        await expect(
          catchKind(client.listAgents({ cursor: null })),
        ).resolves.toBe("unavailable");
      },
    );

    it("失敗の内容に API キーを含めない", async () => {
      const { client } = createClient(
        Response.json({ error: "x" }, { status: 401 }),
      );

      const error = await client.listAgents({ cursor: null }).catch((e) => e);

      expect(String(error)).not.toContain("test-key");
    });
  });

  it("接続先を指定したときは、その接続先に問い合わせる", async () => {
    const fetchFn = vi.fn(async (_url: URL, _init: RequestInit) =>
      Response.json({ items: [] }),
    );
    const client = createCursorApiClient({
      apiKey: "test-key",
      baseUrl: "http://127.0.0.1:4010",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    await client.listAgents({ cursor: null });

    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      "http://127.0.0.1:4010/v1/agents?limit=100&includeArchived=true",
    );
  });
});
