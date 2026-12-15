import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, fetchDashboard, fetchRunDetail } from "../api-client";

const stubFetch = (response: Response | Error) => {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const catchError = async (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchDashboard", () => {
  it("ダッシュボードのデータを取得して返す", async () => {
    const data = { source: "sample", agents: [] };
    const fetchMock = stubFetch(Response.json(data));

    await expect(fetchDashboard()).resolves.toEqual(data);
    expect(fetchMock).toHaveBeenCalledWith("/api/dashboard", {
      headers: { Accept: "application/json" },
    });
  });

  it("サーバーが失敗の種類を返したときは、その種類を呼び出し元に伝える", async () => {
    stubFetch(Response.json({ error: "cursor_unauthorized" }, { status: 502 }));

    const error = await catchError(fetchDashboard());

    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).code).toBe("cursor_unauthorized");
  });

  it.each([
    [
      "知らない種類の失敗",
      Response.json({ error: "something_new" }, { status: 500 }),
    ],
    ["JSON でない失敗の応答", new Response("<html></html>", { status: 500 })],
    [
      "サインインが切れたときの応答",
      Response.json(
        { error: "unauthorized", reason: "missing_header" },
        { status: 401 },
      ),
    ],
  ])("%sは、種類の分からない失敗として伝える", async (_label, response) => {
    stubFetch(response);

    const error = await catchError(fetchDashboard());

    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).code).toBeNull();
  });

  it("通信できなかったときも、種類の分からない失敗として伝える", async () => {
    stubFetch(new TypeError("Failed to fetch"));

    const error = await catchError(fetchDashboard());

    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).code).toBeNull();
  });
});

describe("fetchRunDetail", () => {
  it("エージェントと run を指定して、run の詳細を取得する", async () => {
    const detail = { id: "run-1", status: "FINISHED" };
    const fetchMock = stubFetch(Response.json(detail));

    await expect(
      fetchRunDetail({ agentId: "bc-1", runId: "run-1" }),
    ).resolves.toEqual(detail);
    expect(fetchMock).toHaveBeenCalledWith("/api/agents/bc-1/runs/run-1", {
      headers: { Accept: "application/json" },
    });
  });

  it("ID に区切り文字が含まれていても、別のパスとして解釈されないようにする", async () => {
    const fetchMock = stubFetch(Response.json({}));

    await fetchRunDetail({ agentId: "a/b", runId: "../c" });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/agents/a%2Fb/runs/..%2Fc",
      expect.anything(),
    );
  });
});
