"use client";

import clsx from "clsx";
import { useEffect } from "react";
import type { AgentSummary } from "~/lib/dashboard-types";
import {
  BOARD_COLUMN_LABELS,
  BOARD_COLUMN_TONES,
  BOARD_REASON_LABELS,
  getAgentDisplayName,
} from "~/lib/display";
import { parseGithubRepoUrl } from "~/lib/github-url";
import type { AgentBoardState } from "~/lib/resolve-agent-board-state";
import { PullRequestChip } from "./PullRequestChip";
import { RunDetailView } from "./RunDetailView";
import { RunRail } from "./RunRail";

interface AgentDetailPanelProps {
  agent: AgentSummary;
  boardState: AgentBoardState;
  selectedRunId: string | null;
  now: Date;
  onSelectRun: (runId: string) => void;
  onClose: () => void;
}

export function AgentDetailPanel({
  agent,
  boardState: { column, reason },
  selectedRunId,
  now,
  onSelectRun,
  onClose,
}: AgentDetailPanelProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const chronologicalRuns = [...agent.runsNewestFirst].reverse();
  const selectedRun = agent.runsNewestFirst.find(
    (run) => run.id === selectedRunId,
  );

  return (
    <aside className="panel" aria-label="エージェントの詳細">
      <div className="panel__header">
        <div>
          <p
            className={clsx(
              "panel__state",
              `tone-${BOARD_COLUMN_TONES[column]}`,
            )}
          >
            {BOARD_COLUMN_LABELS[column]} ・ {BOARD_REASON_LABELS[reason]}
          </p>
          <h2 className="panel__title">{getAgentDisplayName(agent.name)}</h2>
        </div>
        <button
          type="button"
          className="button button--ghost"
          aria-label="詳細を閉じる"
          onClick={onClose}
        >
          閉じる
        </button>
      </div>

      {agent.url && (
        <a
          className="link"
          href={agent.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Cursor で開く <span aria-hidden="true">↗</span>
        </a>
      )}

      {agent.branches.length > 0 && (
        <section className="panel__section">
          <h3 className="panel__heading">ブランチと PR</h3>
          <ul className="branches">
            {agent.branches.map((branch) => (
              <li
                key={`${branch.repoUrl}:${branch.branch ?? branch.prUrl ?? ""}`}
                className="branches__item"
              >
                <div className="branches__name">
                  {parseGithubRepoUrl(branch.repoUrl)?.repo ?? branch.repoUrl}
                  {branch.branch && ` / ${branch.branch}`}
                </div>
                {branch.pullRequest && (
                  <div className="branches__title">
                    {branch.pullRequest.title}
                  </div>
                )}
                <div className="branches__meta">
                  {branch.prUrl && (
                    <PullRequestChip
                      prUrl={branch.prUrl}
                      pullRequest={branch.pullRequest}
                    />
                  )}
                  {branch.pullRequest && (
                    <span>
                      <span className="tone-success">
                        +{branch.pullRequest.additions}
                      </span>{" "}
                      <span className="tone-danger">
                        −{branch.pullRequest.deletions}
                      </span>
                    </span>
                  )}
                  {branch.nonMergeCommits && (
                    <span>コミット {branch.nonMergeCommits.length} 件</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel__section">
        <h3 className="panel__heading">run のタイムライン</h3>
        {chronologicalRuns.length === 0 || !selectedRun ? (
          <p className="empty">run を取得できていません</p>
        ) : (
          <>
            <p className="section__hint">
              直近 {chronologicalRuns.length} 件を古い順に並べています。↑ ↓
              キーで前後に移動できます。
            </p>
            <div className="panel__runs">
              <RunRail
                runsOldestFirst={chronologicalRuns}
                selectedRunId={selectedRun.id}
                onSelectRun={onSelectRun}
              />
              <RunDetailView
                key={selectedRun.id}
                agentId={agent.id}
                run={selectedRun}
                now={now}
              />
            </div>
          </>
        )}
      </section>
    </aside>
  );
}
