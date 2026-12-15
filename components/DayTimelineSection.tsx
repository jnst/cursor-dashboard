import clsx from "clsx";
import type { DayTimeline, TimelineSegment } from "~/lib/build-day-timeline";
import {
  getAgentDisplayName,
  RUN_STATUS_LABELS,
  RUN_STATUS_TONES,
} from "~/lib/display";
import { formatClock } from "~/lib/format";

interface DayTimelineSectionProps {
  timeline: DayTimeline;
  dayLabel: string;
  selectedRunId: string | null;
  onSelectRun: (selection: { agentId: string; runId: string }) => void;
}

export function DayTimelineSection({
  timeline: { ticks, lanes, nowOffsetRatioWithinRange },
  dayLabel,
  selectedRunId,
  onSelectRun,
}: DayTimelineSectionProps) {
  return (
    <section className="section" aria-labelledby="timeline-heading">
      <div className="section__header">
        <h2 id="timeline-heading" className="section__title">
          {dayLabel}のタイムライン
        </h2>
        <p className="section__hint">
          帯は run 1 回ぶんです。押すと、その run の内容を開きます。
        </p>
      </div>
      {lanes.length === 0 ? (
        <p className="empty">この日に動いた run はありません</p>
      ) : (
        <div className="timeline">
          <div className="timeline__row timeline__row--axis">
            <div className="timeline__name" />
            <div className="timeline__track timeline__track--axis">
              {ticks.map((tick) => (
                <span
                  key={tick.at.getTime()}
                  className="timeline__tick"
                  style={{ left: toPercent(tick.offsetRatio) }}
                >
                  {formatClock(tick.at)}
                </span>
              ))}
            </div>
          </div>
          {lanes.map((lane) => (
            <div key={lane.agentId} className="timeline__row">
              <div className="timeline__name" title={lane.agentName}>
                {getAgentDisplayName(lane.agentName)}
              </div>
              <div className="timeline__track">
                {ticks.map((tick) => (
                  <span
                    key={tick.at.getTime()}
                    className="timeline__grid"
                    style={{ left: toPercent(tick.offsetRatio) }}
                  />
                ))}
                {nowOffsetRatioWithinRange !== null && (
                  <span
                    className="timeline__now"
                    style={{ left: toPercent(nowOffsetRatioWithinRange) }}
                  />
                )}
                {lane.segments.map((segment) => (
                  <button
                    key={segment.runId}
                    type="button"
                    className={clsx(
                      "timeline__segment",
                      `tone-${RUN_STATUS_TONES[segment.status]}`,
                      segment.runId === selectedRunId &&
                        "timeline__segment--selected",
                    )}
                    style={{
                      left: toPercent(segment.offsetRatio),
                      width: toPercent(segment.widthRatio),
                    }}
                    title={getSegmentLabel(segment)}
                    aria-label={`${getAgentDisplayName(lane.agentName)} ${getSegmentLabel(segment)}`}
                    onClick={() =>
                      onSelectRun({
                        agentId: lane.agentId,
                        runId: segment.runId,
                      })
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const toPercent = (ratio: number): string => `${ratio * 100}%`;

const getSegmentLabel = ({ startAt, endAt, status }: TimelineSegment): string =>
  `${formatClock(startAt)}〜${formatClock(endAt)} ${RUN_STATUS_LABELS[status]}`;
