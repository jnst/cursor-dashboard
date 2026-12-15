import { describe, expect, it } from "vitest";
import { buildDayTimeline } from "../build-day-timeline";
import { createAgent, createRun } from "./helpers/factories";

const DAY_START = new Date("2026-11-14T00:00:00+09:00");
const NOW = new Date("2026-11-14T15:30:00+09:00");

const jst = (time: string): string =>
  new Date(`2026-11-14T${time}:00+09:00`).toISOString();

describe("buildDayTimeline", () => {
  it("run のある時間帯を 1 時間単位で切り出し、その中での位置と長さを帯にする", () => {
    const agent = createAgent({
      id: "agent-1",
      name: "調査",
      runsNewestFirst: [
        createRun({
          id: "run-1",
          createdAt: jst("09:30"),
          updatedAt: jst("11:00"),
        }),
      ],
    });

    const timeline = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });

    expect(timeline.rangeStart).toEqual(new Date(jst("09:00")));
    const endExtendedToMinimumSixHours = new Date(jst("15:00"));
    expect(timeline.rangeEnd).toEqual(endExtendedToMinimumSixHours);
    expect(timeline.lanes).toEqual([
      {
        agentId: "agent-1",
        agentName: "調査",
        segments: [
          {
            runId: "run-1",
            status: "FINISHED",
            startAt: new Date(jst("09:30")),
            endAt: new Date(jst("11:00")),
            offsetRatio: 0.5 / 6,
            widthRatio: 1.5 / 6,
          },
        ],
      },
    ]);
  });

  it("実行中の run は、現在時刻までを帯の長さにする", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({
          status: "RUNNING",
          createdAt: jst("15:00"),
          updatedAt: jst("15:05"),
        }),
      ],
    });

    const { lanes } = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });

    expect(lanes[0]?.segments[0]?.endAt).toEqual(NOW);
  });

  it("前日から続く run は、その日の 0 時から始まる帯にする", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({
          createdAt: "2026-11-13T14:00:00.000Z",
          updatedAt: jst("01:00"),
        }),
      ],
    });

    const timeline = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });

    expect(timeline.rangeStart).toEqual(DAY_START);
    expect(timeline.lanes[0]?.segments[0]).toMatchObject({
      startAt: DAY_START,
      endAt: new Date(jst("01:00")),
      offsetRatio: 0,
    });
  });

  it("翌日に続く run は、その日の終わりで帯を切る", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({
          createdAt: jst("23:00"),
          updatedAt: "2026-11-14T16:00:00.000Z",
        }),
      ],
    });

    const timeline = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });

    const dayEnd = new Date("2026-11-14T15:00:00.000Z");
    expect(timeline.rangeEnd).toEqual(dayEnd);
    expect(timeline.lanes[0]?.segments[0]?.endAt).toEqual(dayEnd);
  });

  it("その日に動いていないエージェントは並べない", () => {
    const agents = [
      createAgent({
        id: "yesterday",
        runsNewestFirst: [
          createRun({
            createdAt: "2026-11-13T10:00:00.000Z",
            updatedAt: "2026-11-13T11:00:00.000Z",
          }),
        ],
      }),
      createAgent({
        id: "tomorrow",
        runsNewestFirst: [
          createRun({
            createdAt: "2026-11-14T15:00:00.000Z",
            updatedAt: "2026-11-14T16:00:00.000Z",
          }),
        ],
      }),
    ];

    const timeline = buildDayTimeline({
      agents,
      dayStart: DAY_START,
      now: NOW,
    });

    expect(timeline.lanes).toEqual([]);
    expect(timeline.rangeStart).toEqual(DAY_START);
    const nextDayStart = new Date("2026-11-15T00:00:00+09:00");
    expect(timeline.rangeEnd).toEqual(nextDayStart);
  });

  it("エージェントは最初の run が早い順に、run は開始が早い順に並べる", () => {
    const agents = [
      createAgent({
        id: "later",
        runsNewestFirst: [
          createRun({
            id: "later-run",
            createdAt: jst("13:00"),
            updatedAt: jst("13:30"),
          }),
        ],
      }),
      createAgent({
        id: "earlier",
        runsNewestFirst: [
          createRun({
            id: "second",
            createdAt: jst("12:00"),
            updatedAt: jst("12:30"),
          }),
          createRun({
            id: "first",
            createdAt: jst("10:00"),
            updatedAt: jst("10:30"),
          }),
        ],
      }),
    ];

    const { lanes } = buildDayTimeline({
      agents,
      dayStart: DAY_START,
      now: NOW,
    });

    expect(lanes.map((lane) => lane.agentId)).toEqual(["earlier", "later"]);
    expect(lanes[0]?.segments.map((segment) => segment.runId)).toEqual([
      "first",
      "second",
    ]);
  });

  it("現在時刻が表示範囲の中にあるときだけ、現在位置を返す", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({ createdAt: jst("12:00"), updatedAt: jst("14:00") }),
      ],
    });

    const today = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });
    const viewedNextDay = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: new Date("2026-11-15T06:30:00.000Z"),
    });

    const hoursFromRangeStartToNow = 3.5;
    const rangeHours = 6;
    expect(today.nowOffsetRatioWithinRange).toBeCloseTo(
      hoursFromRangeStartToNow / rangeHours,
    );
    expect(viewedNextDay.nowOffsetRatioWithinRange).toBeNull();
  });

  it("目盛りは、表示範囲が 6 時間なら 1 時間おき、1 日全体なら 3 時間おきに刻む", () => {
    const short = buildDayTimeline({
      agents: [
        createAgent({
          runsNewestFirst: [
            createRun({ createdAt: jst("09:00"), updatedAt: jst("10:00") }),
          ],
        }),
      ],
      dayStart: DAY_START,
      now: NOW,
    });
    const wholeDay = buildDayTimeline({
      agents: [],
      dayStart: DAY_START,
      now: NOW,
    });

    expect(short.ticks.map((tick) => tick.at)).toEqual(
      ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"].map(
        (time) => new Date(jst(time)),
      ),
    );
    expect(short.ticks.at(-1)?.offsetRatio).toBe(1);
    expect(wholeDay.ticks).toHaveLength(9);
    expect(wholeDay.ticks[1]?.at).toEqual(new Date(jst("03:00")));
  });

  it("終了時刻が開始時刻より前に記録されている run は、長さ 0 の帯として扱う", () => {
    const agent = createAgent({
      runsNewestFirst: [
        createRun({ createdAt: jst("10:00"), updatedAt: jst("09:00") }),
      ],
    });

    const { lanes } = buildDayTimeline({
      agents: [agent],
      dayStart: DAY_START,
      now: NOW,
    });

    expect(lanes[0]?.segments[0]).toMatchObject({
      startAt: new Date(jst("10:00")),
      endAt: new Date(jst("10:00")),
      widthRatio: 0,
    });
  });
});
