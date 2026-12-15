import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "~/lib/api-client";
import { useRunDetail } from "../use-run-detail";
import { createQueryWrapper } from "./helpers/create-query-wrapper";

const { fetchRunDetailMock } = vi.hoisted(() => ({
  fetchRunDetailMock: vi.fn(),
}));

vi.mock("~/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/api-client")>()),
  fetchRunDetail: fetchRunDetailMock,
}));

const UPDATED_AT = "2026-11-14T01:30:00.000Z";
const RUN = {
  agentId: "bc-1",
  runId: "run-1",
  refetchOnStatus: "RUNNING",
} as const;
const createDetail = (result: string) => ({
  id: "run-1",
  status: "FINISHED",
  result,
});

const waitUntilFetchWouldHaveStarted = () =>
  new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useRunDetail", () => {
  it("選択中の run の詳細を取得して返す", async () => {
    const detail = createDetail("完了しました");
    fetchRunDetailMock.mockResolvedValue(detail);

    const { result } = renderHook(
      () => useRunDetail({ ...RUN, refetchOnUpdatedAt: UPDATED_AT }),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => expect(result.current.data).toEqual(detail));
    expect(fetchRunDetailMock).toHaveBeenCalledTimes(1);
    expect(fetchRunDetailMock).toHaveBeenCalledWith({
      agentId: "bc-1",
      runId: "run-1",
    });
  });

  it("run が選ばれていない間は、取得しない", async () => {
    const { result } = renderHook(
      () =>
        useRunDetail({
          agentId: "bc-1",
          runId: null,
          refetchOnStatus: null,
          refetchOnUpdatedAt: null,
        }),
      { wrapper: createQueryWrapper() },
    );

    await waitUntilFetchWouldHaveStarted();
    expect(fetchRunDetailMock).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("run が進んで最終更新時刻が変わったら、詳細を取り直す", async () => {
    fetchRunDetailMock
      .mockResolvedValueOnce(createDetail("途中"))
      .mockResolvedValueOnce(createDetail("完了しました"));

    const { result, rerender } = renderHook(
      ({ updatedAt }) =>
        useRunDetail({ ...RUN, refetchOnUpdatedAt: updatedAt }),
      {
        wrapper: createQueryWrapper(),
        initialProps: { updatedAt: UPDATED_AT },
      },
    );
    await waitFor(() => expect(result.current.data?.result).toBe("途中"));

    rerender({ updatedAt: "2026-11-14T01:45:00.000Z" });

    await waitFor(() =>
      expect(result.current.data?.result).toBe("完了しました"),
    );
    expect(fetchRunDetailMock).toHaveBeenCalledTimes(2);
  });

  it("最終更新時刻が変わらなくても、run が終了したら詳細を取り直す", async () => {
    fetchRunDetailMock
      .mockResolvedValueOnce(createDetail("途中"))
      .mockResolvedValueOnce(createDetail("完了しました"));

    const { result, rerender } = renderHook(
      ({ status }: { status: "RUNNING" | "FINISHED" }) =>
        useRunDetail({
          ...RUN,
          refetchOnStatus: status,
          refetchOnUpdatedAt: UPDATED_AT,
        }),
      {
        wrapper: createQueryWrapper(),
        initialProps: { status: "RUNNING" },
      },
    );
    await waitFor(() => expect(result.current.data?.result).toBe("途中"));

    rerender({ status: "FINISHED" });

    await waitFor(() =>
      expect(result.current.data?.result).toBe("完了しました"),
    );
    expect(fetchRunDetailMock).toHaveBeenCalledTimes(2);
  });

  it("取得に失敗したときは、失敗の種類を画面に渡す", async () => {
    fetchRunDetailMock.mockRejectedValue(new ApiRequestError("not_found"));

    const { result } = renderHook(
      () => useRunDetail({ ...RUN, refetchOnUpdatedAt: UPDATED_AT }),
      { wrapper: createQueryWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ code: "not_found" });
  });
});
