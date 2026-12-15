"use client";

import clsx from "clsx";
import { type KeyboardEvent, useEffect, useRef } from "react";
import type { RunSummary } from "~/lib/dashboard-types";
import { RUN_STATUS_LABELS, RUN_STATUS_TONES } from "~/lib/display";
import { formatDateTime } from "~/lib/format";
import { isActiveRunStatus } from "~/lib/resolve-agent-board-state";
import { StatusDot } from "./StatusDot";

interface RunRailProps {
  runsOldestFirst: RunSummary[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
}

export function RunRail({
  runsOldestFirst,
  selectedRunId,
  onSelectRun,
}: RunRailProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const selectedIndex = runsOldestFirst.findIndex(
    (run) => run.id === selectedRunId,
  );

  useEffect(function focusSelectedRunOnOpen() {
    listRef.current
      ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
      ?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    const step = STEP_BY_KEY[event.key];
    if (step === undefined) return;
    const nextIndex = selectedIndex + step;
    const nextRun = runsOldestFirst[nextIndex];
    if (!nextRun) return;

    event.preventDefault();
    onSelectRun(nextRun.id);
    event.currentTarget
      .querySelector<HTMLButtonElement>(`[data-index="${nextIndex}"]`)
      ?.focus();
  };

  return (
    <ol ref={listRef} className="rail" onKeyDown={handleKeyDown}>
      {runsOldestFirst.map((run, index) => {
        const isSelected = run.id === selectedRunId;
        return (
          <li key={run.id} className="rail__item">
            <button
              type="button"
              data-index={index}
              className={clsx(
                "rail__node",
                isSelected && "rail__node--selected",
              )}
              aria-current={isSelected ? "true" : undefined}
              tabIndex={
                isSelected || (selectedIndex === -1 && index === 0) ? 0 : -1
              }
              onClick={() => onSelectRun(run.id)}
            >
              <StatusDot
                tone={RUN_STATUS_TONES[run.status]}
                isPulsing={isActiveRunStatus(run.status)}
              />
              <span className="rail__time">
                {formatDateTime(new Date(run.createdAt))}
              </span>
              <span
                className={clsx(
                  "rail__status",
                  `tone-${RUN_STATUS_TONES[run.status]}`,
                )}
              >
                {RUN_STATUS_LABELS[run.status]}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const STEP_BY_KEY: Record<string, number | undefined> = {
  ArrowUp: -1,
  ArrowDown: 1,
};
