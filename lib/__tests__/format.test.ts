import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatDateTime,
  formatDayLabel,
  formatDuration,
  formatRelativeTime,
} from "../format";

const NOW = new Date("2026-11-14T12:00:00+09:00");

describe("formatRelativeTime", () => {
  it.each([
    ["59 秒前", 59_000, "たった今"],
    ["ちょうど 1 分前", 60_000, "1分前"],
    ["3 時間前", 3 * 60 * 60_000, "3時間前"],
    ["2 日前", 2 * 24 * 60 * 60_000, "2日前"],
  ])("%sの時刻を、現在からの隔たりとして表す", (_label, agoMs, expected) => {
    const date = new Date(NOW.getTime() - agoMs);

    expect(formatRelativeTime({ date, now: NOW })).toBe(expected);
  });

  it("端末の時計のずれで少し未来になった時刻も、たった今として表す", () => {
    const date = new Date(NOW.getTime() + 30_000);

    expect(formatRelativeTime({ date, now: NOW })).toBe("たった今");
  });
});

describe("formatDuration", () => {
  it.each([
    ["負の値", -1, "0秒"],
    ["0 ミリ秒", 0, "0秒"],
    ["59.9 秒", 59_900, "59秒"],
    ["ちょうど 1 分", 60_000, "1分"],
    ["59 分 59 秒", 3_599_000, "59分"],
    ["ちょうど 1 時間", 3_600_000, "1時間"],
    ["1 時間 5 分", 3_900_000, "1時間5分"],
  ])("%sを、読みやすい所要時間にする", (_label, ms, expected) => {
    expect(formatDuration({ ms })).toBe(expected);
  });
});

describe("formatClock / formatDateTime", () => {
  it("時刻を 24 時間表記で表す", () => {
    expect(formatClock(new Date("2026-11-14T05:07:00.000Z"))).toBe("14:07");
  });

  it("日時を月日と時刻で表す", () => {
    expect(formatDateTime(new Date("2026-11-03T00:05:00.000Z"))).toBe(
      "11/3 09:05",
    );
  });
});

describe("formatDayLabel", () => {
  it.each([
    ["当日", "2026-11-13T15:00:00.000Z", "今日"],
    ["前日", "2026-11-12T15:00:00.000Z", "昨日"],
    ["2 日前", "2026-11-11T15:00:00.000Z", "11/12(木)"],
  ])(
    "%sの日付を、今日からの近さに応じた呼び方にする",
    (_label, day, expected) => {
      expect(formatDayLabel({ day: new Date(day), now: NOW })).toBe(expected);
    },
  );
});
