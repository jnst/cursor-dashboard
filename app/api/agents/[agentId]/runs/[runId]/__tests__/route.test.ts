import { beforeEach, describe, expect, it, vi } from "vitest";
import { CursorApiError } from "~/server/cursor-api";
import { GET } from "../route";

const { loadRunDetailMock } = vi.hoisted(() => ({
  loadRunDetailMock: vi.fn(),
}));

vi.mock("~/server/dashboard-service", () => ({
  loadRunDetail: loadRunDetailMock,
}));

const callGet = ({
  agentId = "bc-1",
  runId = "run-1",
}: {
  agentId?: string;
  runId?: string;
} = {}) =>
  GET(new Request("http://localhost/api/agents/x/runs/y"), {
    params: Promise.resolve({ agentId, runId }),
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/agents/[agentId]/runs/[runId]", () => {
  it("指定した run の詳細を、共有キャッシュに載らない形で返す", async () => {
    const detail = { id: "run-1", status: "FINISHED", result: "完了しました" };
    loadRunDetailMock.mockResolvedValue(detail);

    const response = await callGet();

    expect(loadRunDetailMock).toHaveBeenCalledWith({
      agentId: "bc-1",
      runId: "run-1",
      now: expect.any(Date),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual(detail);
  });

  it.each([
    ["エージェントの ID にパスの区切りが含まれる", { agentId: "../me" }],
    ["run の ID にパスの区切りが含まれる", { runId: "a/b" }],
    ["ID に問い合わせ文字列が含まれる", { runId: "run-1?x=1" }],
    ["ID が空", { agentId: "" }],
    ["ID が長すぎる", { runId: "a".repeat(129) }],
  ])(
    "%sときは、Cursor に問い合わせずに不正なリクエストとして断る",
    async (_label, ids) => {
      const response = await callGet(ids);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_request",
      });
      expect(loadRunDetailMock).not.toHaveBeenCalled();
    },
  );

  it("ID が上限ちょうどの長さなら受け付ける", async () => {
    loadRunDetailMock.mockResolvedValue({ id: "x" });

    const response = await callGet({ runId: "a".repeat(128) });

    expect(response.status).toBe(200);
  });

  it("run が見つからないときは、見つからないと返す", async () => {
    loadRunDetailMock.mockResolvedValue(null);

    const response = await callGet();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
  });

  it.each([
    ["Cursor に run が存在しない", "not_found", 404, "not_found"],
    ["API キーが拒否された", "unauthorized", 502, "cursor_unauthorized"],
    ["レート制限に達した", "rate_limited", 503, "cursor_rate_limited"],
    ["Cursor から取得できなかった", "unavailable", 502, "cursor_unavailable"],
  ] as const)(
    "%sときは、失敗の種類だけを返す",
    async (_label, kind, httpStatus, code) => {
      loadRunDetailMock.mockRejectedValue(new CursorApiError(kind));

      const response = await callGet();

      expect(response.status).toBe(httpStatus);
      await expect(response.json()).resolves.toEqual({ error: code });
    },
  );
});
