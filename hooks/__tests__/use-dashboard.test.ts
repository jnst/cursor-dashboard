import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "~/lib/api-client";
import { useDashboard } from "../use-dashboard";
import { createQueryWrapper } from "./helpers/create-query-wrapper";

const { fetchDashboardMock, fetchManuallyMock } = vi.hoisted(() => ({
  fetchManuallyMock: vi.fn(),
  fetchDashboardMock: vi.fn(),
}));

vi.mock("~/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/api-client")>()),
  fetchDashboard: fetchDashboardMock,
  fetchDashboardByManualRefresh: fetchManuallyMock,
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

  it("画面を開いている間は、5 分ごとにデータを取り直す", async () => {
    vi.useFakeTimers();
    const first = createDashboard("2026-11-14T03:00:00.000Z");
    const second = createDashboard("2026-11-14T03:05:00.000Z");
    fetchDashboardMock
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);

    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });
    await advanceTime(0);
    expect(result.current.data).toEqual(first);

    await advanceTime(299_999);
    expect(fetchDashboardMock).toHaveBeenCalledTimes(1);

    await advanceTime(1);
    expect(fetchDashboardMock).toHaveBeenCalledTimes(2);

    await advanceTime(REFETCH_RENDER_SETTLE_MS);
    expect(result.current.data).toEqual(second);
  });

  it("手動で更新すると、保存済みの結果を使わない取得をして表示を差し替える", async () => {
    const first = createDashboard("2026-11-14T03:00:00.000Z");
    const second = createDashboard("2026-11-14T03:01:00.000Z");
    fetchDashboardMock.mockResolvedValue(first);
    fetchManuallyMock.mockResolvedValue(second);
    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current.data).toEqual(first));

    await act(() => result.current.refreshManually());

    await waitFor(() => expect(result.current.data).toEqual(second));
    expect(fetchDashboardMock).toHaveBeenCalledTimes(1);
    expect(fetchManuallyMock).toHaveBeenCalledTimes(1);
  });

  it("手動の更新に失敗したときは、前回のデータを残して失敗を伝える", async () => {
    const first = createDashboard("2026-11-14T03:00:00.000Z");
    fetchDashboardMock.mockResolvedValue(first);
    fetchManuallyMock.mockRejectedValue(
      new ApiRequestError("cursor_unavailable"),
    );
    const { result } = renderHook(() => useDashboard(), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => expect(result.current.data).toEqual(first));

    await act(() => result.current.refreshManually());

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toEqual(first);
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
    await advanceTime(300_000 + REFETCH_RENDER_SETTLE_MS);

    expect(result.current.isError).toBe(true);
    expect(result.current.data).toEqual(first);
    expect(result.current.error).toMatchObject({ code: "cursor_rate_limited" });
  });
});
