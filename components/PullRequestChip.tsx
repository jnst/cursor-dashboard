import clsx from "clsx";
import type { AgentBranch } from "~/lib/dashboard-types";
import { getPullRequestDisplay } from "~/lib/display";
import { parseGithubPullRequestUrl } from "~/lib/github-url";

interface PullRequestChipProps {
  prUrl: string;
  pullRequest: AgentBranch["pullRequest"];
}

export function PullRequestChip({ prUrl, pullRequest }: PullRequestChipProps) {
  const { label, tone } = getPullRequestDisplay(pullRequest);
  const number =
    pullRequest?.number ?? parseGithubPullRequestUrl(prUrl)?.number;

  return (
    <a
      className={clsx("chip", "chip--link", `tone-${tone}`)}
      href={prUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="chip__strong">{number ? `PR #${number}` : "PR"}</span>
      <span>{label}</span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}
