import { describe, expect, it } from "vitest";
import {
  getAgentDisplayName,
  getApiErrorLabel,
  getPullRequestDisplay,
} from "../display";

describe("getApiErrorLabel", () => {
  it("Cursor の API キーが拒否されたときは、設定値の確認を促す", () => {
    expect(getApiErrorLabel("cursor_unauthorized")).toContain(
      "CLOUD_AGENTS_API_KEY",
    );
  });

  it("原因が分からない失敗は、自動で取得し直すことだけを伝える", () => {
    expect(getApiErrorLabel(null)).toBe(
      "情報を取得できませんでした。しばらくすると自動で取得し直します。",
    );
  });
});

describe("getPullRequestDisplay", () => {
  it.each([
    ["マージ済み", { state: "MERGED", isDraft: false }, "Merged", "success"],
    ["クローズ済み", { state: "CLOSED", isDraft: false }, "Closed", "danger"],
    ["レビュー可能", { state: "OPEN", isDraft: false }, "Open", "running"],
    ["ドラフト", { state: "OPEN", isDraft: true }, "Draft", "muted"],
    [
      "ドラフトのままマージ済み",
      { state: "MERGED", isDraft: true },
      "Merged",
      "success",
    ],
  ] as const)(
    "%sの PR を、GitHub と同じ呼び方で表す",
    (_label, pullRequest, label, tone) => {
      expect(getPullRequestDisplay(pullRequest)).toEqual({ label, tone });
    },
  );

  it("GitHub から取得できていない PR は、状態不明と表す", () => {
    expect(getPullRequestDisplay(null)).toEqual({
      label: "状態不明",
      tone: "muted",
    });
  });
});

describe("getAgentDisplayName", () => {
  it("名前のあるエージェントは、その名前を表示する", () => {
    expect(getAgentDisplayName("README を追加")).toBe("README を追加");
  });

  it.each([
    ["空", ""],
    ["空白だけ", "   "],
  ])("名前が%sのエージェントは、名前なしと表示する", (_label, name) => {
    expect(getAgentDisplayName(name)).toBe("（名前なし）");
  });
});
