import clsx from "clsx";
import type { BoardItem } from "~/lib/build-board";
import {
  BOARD_COLUMN_TONES,
  BOARD_REASON_LABELS,
  getAgentDisplayName,
} from "~/lib/display";
import { formatDuration, formatRelativeTime } from "~/lib/format";
import { parseGithubRepoUrl } from "~/lib/github-url";
import {
  type BoardColumn,
  isActiveRunStatus,
} from "~/lib/resolve-agent-board-state";
import { PullRequestChip } from "./PullRequestChip";
import { StatusDot } from "./StatusDot";

interface AgentCardProps {
  item: BoardItem;
  column: BoardColumn;
  now: Date;
  isSelected: boolean;
  onSelect: (agentId: string) => void;
}

export function AgentCard({
  item: { agent, reason },
  column,
  now,
  isSelected,
  onSelect,
}: AgentCardProps) {
  const latestRun = agent.runsNewestFirst[0];
  const isRunActive = latestRun ? isActiveRunStatus(latestRun.status) : false;

  return (
    <article className={clsx("card", isSelected && "card--selected")}>
      <button
        type="button"
        className="card__title"
        aria-pressed={isSelected}
        onClick={() => onSelect(agent.id)}
      >
        <StatusDot
          tone={BOARD_COLUMN_TONES[column]}
          isPulsing={column === "running"}
        />
        <span>{getAgentDisplayName(agent.name)}</span>
      </button>

      <p className={clsx("card__reason", `tone-${BOARD_COLUMN_TONES[column]}`)}>
        {BOARD_REASON_LABELS[reason]}
      </p>

      {agent.branches.map((branch) => {
        const repo = parseGithubRepoUrl(branch.repoUrl)?.repo ?? branch.repoUrl;
        return (
          <div
            key={`${branch.repoUrl}:${branch.branch ?? branch.prUrl ?? ""}`}
            className="card__branch"
          >
            <span className="card__repo">{repo}</span>
            {branch.branch && (
              <span className="card__branch-name" title={branch.branch}>
                {branch.branch}
              </span>
            )}
            {branch.prUrl && (
              <PullRequestChip
                prUrl={branch.prUrl}
                pullRequest={branch.pullRequest}
              />
            )}
          </div>
        );
      })}

      <div className="card__footer">
        <span>
          {latestRun && isRunActive
            ? `開始から ${formatDuration({ ms: now.getTime() - new Date(latestRun.createdAt).getTime() })}`
            : `${formatRelativeTime({ date: new Date(agent.updatedAt), now })}に更新`}
        </span>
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
      </div>
    </article>
  );
}
