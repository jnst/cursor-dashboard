import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "~/lib/api-client";
import { useDashboard } from "../use-dashboard";
import { createQueryWrapper } from "./helpers/create-query-wrapper";

const { fetchDashboardMock } = vi.hoisted(() => ({
  fetchDashboardMock: vi.fn(),
}));

vi.mock("~/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/api-client")>()),
  fetchDashboard: fetchDashboardMock,
}));

const createDashboard = (generatedAt: string) => ({
  source: "live",
  generatedAt,
  agents: [],
});

const REFETCH_RENDER_SETTLE_MS = 10;

const advanceTime = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDashboard", () => {
  it("取得が終わるまでは読み込み中で、終わるとダッシュボードのデータを返す", async () => {
    const dashboard = createDashboard("2026-11-14T03:00:00.000Z");
    fetchDashboardMock.mockResolvedValue(dashboard);

    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });

    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(dashboard));
    expect(result.current.isError).toBe(false);
  });

  it("取得に失敗したときは、失敗の種類を画面に渡す", async () => {
    fetchDashboardMock.mockRejectedValue(
      new ApiRequestError("cursor_unauthorized"),
    );

    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toMatchObject({ code: "cursor_unauthorized" });
  });

  it("画面を開いている間は、1 分ごとにデータを取り直す", async () => {
    vi.useFakeTimers();
    const first = createDashboard("2026-11-14T03:00:00.000Z");
    const second = createDashboard("2026-11-14T03:01:00.000Z");
    fetchDashboardMock
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);

    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });
    await advanceTime(0);
    expect(result.current.data).toEqual(first);

    await advanceTime(59_999);
    expect(fetchDashboardMock).toHaveBeenCalledTimes(1);

    await advanceTime(1);
    expect(fetchDashboardMock).toHaveBeenCalledTimes(2);

    await advanceTime(REFETCH_RENDER_SETTLE_MS);
    expect(result.current.data).toEqual(second);
  });

  it("取り直しに失敗しても、前回取得したデータは表示し続ける", async () => {
    vi.useFakeTimers();
    const first = createDashboard("2026-11-14T03:00:00.000Z");
    fetchDashboardMock
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new ApiRequestError("cursor_rate_limited"));

    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });
    await advanceTime(0);
    await advanceTime(60_000 + REFETCH_RENDER_SETTLE_MS);

    expect(result.current.isError).toBe(true);
    expect(result.current.data).toEqual(first);
    expect(result.current.error).toMatchObject({ code: "cursor_rate_limited" });
  });
});
