export interface GithubRepoRef {
  owner: string;
  repo: string;
}

export interface GithubPullRequestRef extends GithubRepoRef {
  number: number;
}

const REPO_URL_WITH_OPTIONAL_SCHEME_REGEX =
  /^(?:https:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;
const PULL_REQUEST_URL_REGEX =
  /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/;

export const parseGithubRepoUrl = (repoUrl: string): GithubRepoRef | null => {
  const match = REPO_URL_WITH_OPTIONAL_SCHEME_REGEX.exec(repoUrl);
  const [, owner, repo] = match ?? [];
  if (!owner || !repo) return null;
  return { owner, repo };
};

export const parseGithubPullRequestUrl = (
  prUrl: string,
): GithubPullRequestRef | null => {
  const match = PULL_REQUEST_URL_REGEX.exec(prUrl);
  const [, owner, repo, number] = match ?? [];
  if (!owner || !repo || !number) return null;
  return { owner, repo, number: Number(number) };
};

export const toHttpsUrlOrNull = (url: string | null): string | null => {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
};
