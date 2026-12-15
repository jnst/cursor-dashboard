import clsx from "clsx";
import type {
  CountRequiringGithub,
  DailyOutput,
} from "~/lib/build-daily-outputs";
import { formatDayLabel } from "~/lib/format";

type OutputMetric = Exclude<keyof DailyOutput, "dayStart">;

interface MetricDefinition {
  metric: OutputMetric;
  label: string;
  description: string;
}

const METRICS: readonly MetricDefinition[] = [
  {
    metric: "commitCount",
    label: "コミット",
    description:
      "エージェントのブランチに積まれたコミット（マージコミットを除く）",
  },
  {
    metric: "openedPullRequestCount",
    label: "PR 作成",
    description: "この日に作成された PR",
  },
  {
    metric: "mergedPullRequestCount",
    label: "PR マージ",
    description: "この日にマージされた PR",
  },
  {
    metric: "startedRunCount",
    label: "run 開始",
    description: "この日に開始した run（エージェントへの指示 1 回ぶん）",
  },
];

interface OutputStatsProps {
  dailyOutputsOldestFirst: DailyOutput[];
  selectedIndex: number;
  now: Date;
  onSelectDay: (index: number) => void;
}

export function OutputStats({
  dailyOutputsOldestFirst,
  selectedIndex,
  now,
  onSelectDay,
}: OutputStatsProps) {
  const selected = dailyOutputsOldestFirst[selectedIndex];
  if (!selected) return null;
  const selectedDayLabel = formatDayLabel({ day: selected.dayStart, now });

  return (
    <section className="section" aria-labelledby="output-heading">
      <div className="section__header">
        <h2 id="output-heading" className="section__title">
          {selectedDayLabel}のアウトプット
        </h2>
        <div className="day-tabs" role="group" aria-label="表示する日">
          {dailyOutputsOldestFirst.map((output, index) => (
            <button
              key={output.dayStart.getTime()}
              type="button"
              className={clsx(
                "day-tab",
                index === selectedIndex && "day-tab--selected",
              )}
              aria-pressed={index === selectedIndex}
              onClick={() => onSelectDay(index)}
            >
              {formatDayLabel({ day: output.dayStart, now })}
            </button>
          ))}
        </div>
      </div>
      <div className="stats">
        {METRICS.map(({ metric, label, description }) => (
          <OutputStatCard
            key={metric}
            label={label}
            description={description}
            valuesOldestFirst={dailyOutputsOldestFirst.map(
              (output) => output[metric],
            )}
            selectedIndex={selectedIndex}
          />
        ))}
      </div>
    </section>
  );
}

interface OutputStatCardProps {
  label: string;
  description: string;
  valuesOldestFirst: CountRequiringGithub[];
  selectedIndex: number;
}

function OutputStatCard({
  label,
  description,
  valuesOldestFirst,
  selectedIndex,
}: OutputStatCardProps) {
  const selectedValue = valuesOldestFirst[selectedIndex] ?? null;
  const maxValue = Math.max(1, ...valuesOldestFirst.map((value) => value ?? 0));

  return (
    <div className="stat" title={description}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">{selectedValue ?? "—"}</div>
      <div className="stat__bars" aria-hidden="true">
        {valuesOldestFirst.map((value, index) => (
          <span
            key={index}
            className={clsx(
              "stat__bar",
              index === selectedIndex && "stat__bar--selected",
            )}
            style={{ height: `${((value ?? 0) / maxValue) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}
