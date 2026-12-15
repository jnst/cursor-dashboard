import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow } from "../use-now";

const START = new Date("2026-11-14T03:00:00.000Z");

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("最初は現在時刻を返す", () => {
    const { result } = renderHook(() => useNow({ intervalMs: 30_000 }));

    expect(result.current).toEqual(START);
  });

  it("指定した間隔がたつ直前までは時刻を進めず、間隔がたつと現在時刻に進める", () => {
    const { result } = renderHook(() => useNow({ intervalMs: 30_000 }));

    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(result.current).toEqual(START);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toEqual(new Date(START.getTime() + 30_000));
  });

  it("画面を離れたあとは、時刻の更新を止める", () => {
    const { unmount } = renderHook(() => useNow({ intervalMs: 30_000 }));

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
