import { describe, expect, it } from "vitest";
import { buildNotices } from "../build-notices";
import type { DashboardData } from "../dashboard-types";
import {
  GITHUB_ERROR_LABELS,
  GITHUB_NOT_CONFIGURED_LABEL,
  SAMPLE_DATA_LABEL,
  WARNING_LABELS,
} from "../display";

type NoticeData = Pick<DashboardData, "source" | "github" | "warnings">;

const createData = (overrides: Partial<NoticeData> = {}): NoticeData => ({
  source: "live",
  github: { state: "connected" },
  warnings: [],
  ...overrides,
});

describe("buildNotices", () => {
  it("実データを問題なく取得できているときは、注意書きを出さない", () => {
    expect(buildNotices({ data: createData(), refetchError: null })).toEqual(
      [],
    );
  });

  it("サンプルデータを表示しているときは、実際のエージェントではないことを知らせる", () => {
    const notices = buildNotices({
      data: createData({ source: "sample" }),
      refetchError: null,
    });

    expect(notices).toEqual([
      { id: "sample", tone: "info", message: SAMPLE_DATA_LABEL },
    ]);
  });

  it("GitHub のトークンが未設定のときは、コミット数と PR の状態を表示できないことを知らせる", () => {
    const notices = buildNotices({
      data: createData({ github: { state: "not_configured" } }),
      refetchError: null,
    });

    expect(notices).toEqual([
      {
        id: "github-not-configured",
        tone: "info",
        message: GITHUB_NOT_CONFIGURED_LABEL,
      },
    ]);
  });

  it("GitHub からの取得に失敗したときは、その原因を警告として知らせる", () => {
    const notices = buildNotices({
      data: createData({
        github: { state: "error", reason: "no_readable_repository" },
      }),
      refetchError: null,
    });

    expect(notices).toEqual([
      {
        id: "github-error",
        tone: "warning",
        message: GITHUB_ERROR_LABELS.no_readable_repository,
      },
    ]);
  });

  it("一部の情報を取得できていないときは、その内容を 1 件ずつ警告として知らせる", () => {
    const notices = buildNotices({
      data: createData({
        warnings: ["cursor_rate_limited", "agent_details_capped"],
      }),
      refetchError: null,
    });

    expect(notices).toEqual([
      {
        id: "cursor_rate_limited",
        tone: "warning",
        message: WARNING_LABELS.cursor_rate_limited,
      },
      {
        id: "agent_details_capped",
        tone: "warning",
        message: WARNING_LABELS.agent_details_capped,
      },
    ]);
  });

  it("再取得に失敗しているときは、前回の内容を表示していることを最初に知らせる", () => {
    const notices = buildNotices({
      data: createData({ source: "sample" }),
      refetchError: { code: "cursor_rate_limited" },
    });

    expect(notices.map((notice) => notice.id)).toEqual([
      "refetch-error",
      "sample",
    ]);
    expect(notices[0]).toEqual({
      id: "refetch-error",
      tone: "danger",
      message:
        "Cursor API のレート制限に達しました。しばらくすると自動で取得し直します。前回取得した内容を表示しています。",
    });
  });

  it("原因が分からない再取得の失敗でも、前回の内容を表示していることを知らせる", () => {
    const [notice] = buildNotices({
      data: createData(),
      refetchError: { code: null },
    });

    expect(notice?.message).toBe(
      "情報を取得できませんでした。しばらくすると自動で取得し直します。前回取得した内容を表示しています。",
    );
  });
});
