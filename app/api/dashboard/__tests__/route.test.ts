import { beforeEach, describe, expect, it, vi } from "vitest";
import { CursorApiError } from "~/server/cursor-api";
import { GET } from "../route";

const { loadDashboardMock } = vi.hoisted(() => ({
  loadDashboardMock: vi.fn(),
}));

vi.mock("~/server/dashboard-service", () => ({
  loadDashboard: loadDashboardMock,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/dashboard", () => {
  it("ダッシュボードのデータを、共有キャッシュに載らない形で返す", async () => {
    const data = { source: "sample", agents: [] };
    loadDashboardMock.mockResolvedValue(data);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual(data);
  });

  it.each([
    ["API キーが拒否された", "unauthorized", 502, "cursor_unauthorized"],
    ["レート制限に達した", "rate_limited", 503, "cursor_rate_limited"],
    ["Cursor から取得できなかった", "unavailable", 502, "cursor_unavailable"],
  ] as const)(
    "%sときは、失敗の種類だけを返す",
    async (_label, kind, httpStatus, code) => {
      loadDashboardMock.mockRejectedValue(new CursorApiError(kind));

      const response = await GET();

      expect(response.status).toBe(httpStatus);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      await expect(response.json()).resolves.toEqual({ error: code });
    },
  );

  it("想定していない失敗は、握りつぶさずに呼び出し元に伝える", async () => {
    loadDashboardMock.mockRejectedValue(new Error("boom"));

    await expect(GET()).rejects.toThrow("boom");
  });
});
