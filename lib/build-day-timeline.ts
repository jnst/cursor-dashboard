import { addDays, addHours, startOfHour } from "date-fns";
import type { AgentSummary, RunStatus, RunSummary } from "./dashboard-types";
import { isActiveRunStatus } from "./resolve-agent-board-state";

const HOUR_MS = 60 * 60 * 1000;
const MIN_RANGE_HOURS = 6;
const MAX_TICK_COUNT = 9;

export interface TimelineSegment {
  runId: string;
  status: RunStatus;
  startAt: Date;
  endAt: Date;
  offsetRatio: number;
  widthRatio: number;
}

export interface TimelineLane {
  agentId: string;
  agentName: string;
  segments: TimelineSegment[];
}

export interface TimelineTick {
  at: Date;
  offsetRatio: number;
}

export interface DayTimeline {
  rangeStart: Date;
  rangeEnd: Date;
  ticks: TimelineTick[];
  lanes: TimelineLane[];
  nowOffsetRatioWithinRange: number | null;
}

interface BuildDayTimelineInput {
  agents: Pick<AgentSummary, "id" | "name" | "runsNewestFirst">[];
  dayStart: Date;
  now: Date;
}

interface RunSpan {
  agentId: string;
  runId: string;
  status: RunStatus;
  startMs: number;
  endMs: number;
}

export const buildDayTimeline = ({
  agents,
  dayStart,
  now,
}: BuildDayTimelineInput): DayTimeline => {
  const dayStartMs = dayStart.getTime();
  const dayEndMs = addDays(dayStart, 1).getTime();

  const spans = agents.flatMap((agent) =>
    agent.runsNewestFirst.flatMap((run): RunSpan[] => {
      const runStartMs = new Date(run.createdAt).getTime();
      const runEndMs = Math.max(runStartMs, estimateRunEndMs({ run, now }));
      if (runEndMs < dayStartMs || runStartMs >= dayEndMs) return [];
      return [
        {
          agentId: agent.id,
          runId: run.id,
          status: run.status,
          startMs: Math.max(runStartMs, dayStartMs),
          endMs: Math.min(runEndMs, dayEndMs),
        },
      ];
    }),
  );

  const { rangeStartMs, rangeEndMs } = resolveRangeCoveringRuns({
    spans,
    dayStartMs,
    dayEndMs,
  });
  const rangeLengthMs = rangeEndMs - rangeStartMs;
  const toRatio = (timeMs: number): number =>
    (timeMs - rangeStartMs) / rangeLengthMs;

  const lanes = agents
    .map((agent): TimelineLane => {
      const segments = spans
        .filter((span) => span.agentId === agent.id)
        .sort((a, b) => a.startMs - b.startMs)
        .map(
          (span): TimelineSegment => ({
            runId: span.runId,
            status: span.status,
            startAt: new Date(span.startMs),
            endAt: new Date(span.endMs),
            offsetRatio: toRatio(span.startMs),
            widthRatio: (span.endMs - span.startMs) / rangeLengthMs,
          }),
        );
      return { agentId: agent.id, agentName: agent.name, segments };
    })
    .filter((lane) => lane.segments.length > 0)
    .sort(
      (a, b) =>
        (a.segments[0]?.startAt.getTime() ?? 0) -
        (b.segments[0]?.startAt.getTime() ?? 0),
    );

  const nowMs = now.getTime();
  return {
    rangeStart: new Date(rangeStartMs),
    rangeEnd: new Date(rangeEndMs),
    ticks: buildTicksWithinMaxCount({ rangeStartMs, rangeEndMs }).map(
      (tickMs) => ({
        at: new Date(tickMs),
        offsetRatio: toRatio(tickMs),
      }),
    ),
    lanes,
    nowOffsetRatioWithinRange:
      nowMs >= rangeStartMs && nowMs <= rangeEndMs ? toRatio(nowMs) : null,
  };
};

const estimateRunEndMs = ({
  run,
  now,
}: {
  run: Pick<RunSummary, "status" | "updatedAt">;
  now: Date;
}): number =>
  isActiveRunStatus(run.status)
    ? now.getTime()
    : new Date(run.updatedAt).getTime();

const resolveRangeCoveringRuns = ({
  spans,
  dayStartMs,
  dayEndMs,
}: {
  spans: RunSpan[];
  dayStartMs: number;
  dayEndMs: number;
}): { rangeStartMs: number; rangeEndMs: number } => {
  if (spans.length === 0) {
    return { rangeStartMs: dayStartMs, rangeEndMs: dayEndMs };
  }
  const earliestMs = Math.min(...spans.map((span) => span.startMs));
  const latestMs = Math.max(...spans.map((span) => span.endMs));

  let rangeStartMs = Math.max(dayStartMs, startOfHour(earliestMs).getTime());
  const latestHourMs = startOfHour(latestMs).getTime();
  let rangeEndMs = Math.min(
    dayEndMs,
    latestHourMs === latestMs ? latestMs : addHours(latestHourMs, 1).getTime(),
  );

  const minLengthMs = Math.min(
    MIN_RANGE_HOURS * HOUR_MS,
    dayEndMs - dayStartMs,
  );
  if (rangeEndMs - rangeStartMs < minLengthMs) {
    rangeEndMs = Math.min(dayEndMs, rangeStartMs + minLengthMs);
    rangeStartMs = Math.max(dayStartMs, rangeEndMs - minLengthMs);
  }
  return { rangeStartMs, rangeEndMs };
};

const buildTicksWithinMaxCount = ({
  rangeStartMs,
  rangeEndMs,
}: {
  rangeStartMs: number;
  rangeEndMs: number;
}): number[] => {
  const hours = Math.round((rangeEndMs - rangeStartMs) / HOUR_MS);
  const stepHours = [1, 2, 3].find(
    (step) => hours / step + 1 <= MAX_TICK_COUNT,
  );
  const ticks: number[] = [];
  for (
    let tickMs = rangeStartMs;
    tickMs <= rangeEndMs;
    tickMs = addHours(tickMs, stepHours ?? 3).getTime()
  ) {
    ticks.push(tickMs);
  }
  return ticks;
};
