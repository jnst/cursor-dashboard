"use client";

import { useRunDetail } from "~/hooks/use-run-detail";
import { ApiRequestError } from "~/lib/api-client";
import type { RunSummary } from "~/lib/dashboard-types";
import { getApiErrorLabel, RUN_STATUS_LABELS } from "~/lib/display";
import { formatDateTime, formatDuration } from "~/lib/format";
import { isActiveRunStatus } from "~/lib/resolve-agent-board-state";

interface RunDetailViewProps {
  agentId: string;
  run: RunSummary;
  now: Date;
}

export function RunDetailView({ agentId, run, now }: RunDetailViewProps) {
  const { data, isPending, isError, error } = useRunDetail({
    agentId,
    runId: run.id,
    refetchOnStatus: run.status,
    refetchOnUpdatedAt: run.updatedAt,
  });
  const isActive = isActiveRunStatus(run.status);
  const startedAt = new Date(run.createdAt);
  const durationMs = isActive
    ? now.getTime() - startedAt.getTime()
    : (data?.durationMs ?? null);

  return (
    <div className="run-detail">
      <dl className="run-detail__facts">
        <div>
          <dt>状態</dt>
          <dd>{RUN_STATUS_LABELS[run.status]}</dd>
        </div>
        <div>
          <dt>開始</dt>
          <dd>{formatDateTime(startedAt)}</dd>
        </div>
        <div>
          <dt>{isActive ? "経過" : "所要時間"}</dt>
          <dd>
            {durationMs === null ? "—" : formatDuration({ ms: durationMs })}
          </dd>
        </div>
      </dl>

      <h4 className="run-detail__heading">最終返信</h4>
      {isPending && <p className="empty">読み込み中…</p>}
      {isError && (
        <p className="notice notice--danger" role="alert">
          {getApiErrorLabel(
            error instanceof ApiRequestError ? error.code : null,
          )}
        </p>
      )}
      {data &&
        (data.result ? (
          <pre className="run-detail__result">{data.result}</pre>
        ) : (
          <p className="empty">
            {isActive
              ? "実行中のため、まだ返信はありません"
              : "この run には返信がありません"}
          </p>
        ))}
    </div>
  );
}
