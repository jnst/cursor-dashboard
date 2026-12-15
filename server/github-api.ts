import "server-only";
import pLimit from "p-limit";
import { z } from "zod";
import type {
  CommitSummary,
  NotLoadedFromGithub,
  PullRequestSummary,
} from "~/lib/dashboard-types";

const GRAPHQL_URL = "https://api.github.com/graphql";
const REQUEST_TIMEOUT_MS = 15_000;
const LOOKUPS_PER_QUERY = 20;
const QUERY_CONCURRENCY = 3;
const MAX_LATEST_COMMITS_PER_LOOKUP = 100;

export type GithubApiErrorKind =
  | "unauthorized"
  | "rate_limited"
  | "unavailable";

export class GithubApiError extends Error {
  readonly kind: GithubApiErrorKind;

  constructor(kind: GithubApiErrorKind) {
    super(`GitHub API request failed: ${kind}`);
    this.name = "GithubApiError";
    this.kind = kind;
  }
}

export type GithubLookup =
  | { kind: "pull_request"; owner: string; repo: string; number: number }
  | { kind: "branch"; owner: string; repo: string; branch: string };

export interface GithubLookupResult {
  pullRequest: PullRequestSummary | NotLoadedFromGithub;
  nonMergeCommits: CommitSummary[] | NotLoadedFromGithub;
}

interface FetchGithubActivityInput {
  token: string;
  lookups: GithubLookup[];
  fetchFn?: typeof fetch;
}

export const fetchGithubActivity = async ({
  token,
  lookups,
  fetchFn = fetch,
}: FetchGithubActivityInput): Promise<GithubLookupResult[]> => {
  const chunks: GithubLookup[][] = [];
  for (let start = 0; start < lookups.length; start += LOOKUPS_PER_QUERY) {
    chunks.push(lookups.slice(start, start + LOOKUPS_PER_QUERY));
  }

  const limit = pLimit(QUERY_CONCURRENCY);
  const chunkResults = await Promise.all(
    chunks.map((chunk) =>
      limit(() => fetchChunk({ token, lookups: chunk, fetchFn })),
    ),
  );
  return chunkResults.flat();
};

const fetchChunk = async ({
  token,
  lookups,
  fetchFn,
}: Required<FetchGithubActivityInput>): Promise<GithubLookupResult[]> => {
  let response: Response;
  try {
    response = await fetchFn(GRAPHQL_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "cursor-dashboard",
      },
      body: JSON.stringify(buildParameterizedActivityQuery(lookups)),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GithubApiError("unavailable");
  }
  if (!response.ok) {
    throw new GithubApiError(resolveHttpErrorKind(response));
  }

  const body: unknown = await response.json().catch(() => null);
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) {
    throw new GithubApiError("unavailable");
  }
  const { data, errors } = parsed.data;
  if (!data) {
    const isRateLimited = errors?.some(
      (error) => error.type === "RATE_LIMITED",
    );
    throw new GithubApiError(isRateLimited ? "rate_limited" : "unavailable");
  }

  return lookups.map((lookup, index) =>
    toLookupResult({ lookup, item: data[toAlias(index)] }),
  );
};

export const buildParameterizedActivityQuery = (
  lookups: GithubLookup[],
): { query: string; variables: Record<string, string | number> } => {
  const definitions: string[] = [];
  const selections: string[] = [];
  const variables: Record<string, string | number> = {};

  lookups.forEach((lookup, index) => {
    const alias = toAlias(index);
    definitions.push(`$owner${index}: String!`, `$repo${index}: String!`);
    variables[`owner${index}`] = lookup.owner;
    variables[`repo${index}`] = lookup.repo;
    const repository = `repository(owner: $owner${index}, name: $repo${index})`;

    if (lookup.kind === "pull_request") {
      definitions.push(`$number${index}: Int!`);
      variables[`number${index}`] = lookup.number;
      selections.push(
        `${alias}: ${repository} { pullRequest(number: $number${index}) { ${PULL_REQUEST_SELECTION} } }`,
      );
      return;
    }
    definitions.push(`$head${index}: String!`);
    variables[`head${index}`] = lookup.branch;
    selections.push(
      `${alias}: ${repository} { defaultBranchRef { compare(headRef: $head${index}) { commits(last: ${MAX_LATEST_COMMITS_PER_LOOKUP}) { nodes { ${COMMIT_SELECTION} } } } } }`,
    );
  });

  return {
    query: `query AgentBoardActivity(${definitions.join(", ")}) {\n${selections.join("\n")}\n}`,
    variables,
  };
};

const COMMIT_SELECTION = "oid committedDate parents { totalCount }";
const PULL_REQUEST_SELECTION = `number title state isDraft createdAt mergedAt additions deletions commits(last: ${MAX_LATEST_COMMITS_PER_LOOKUP}) { nodes { commit { ${COMMIT_SELECTION} } } }`;

const toAlias = (index: number): string => `item${index}`;

const resolveHttpErrorKind = (response: Response): GithubApiErrorKind => {
  if (response.status === 401) return "unauthorized";
  const isRateLimited =
    response.status === 429 ||
    (response.status === 403 &&
      response.headers.get("x-ratelimit-remaining") === "0");
  return isRateLimited ? "rate_limited" : "unavailable";
};

const toLookupResult = ({
  lookup,
  item,
}: {
  lookup: GithubLookup;
  item: unknown;
}): GithubLookupResult => {
  if (lookup.kind === "pull_request") {
    const parsed = pullRequestItemSchema.safeParse(item);
    const pullRequest = parsed.success ? parsed.data.pullRequest : null;
    if (!pullRequest) return { pullRequest: null, nonMergeCommits: null };
    const { commits, ...summary } = pullRequest;
    return {
      pullRequest: summary,
      nonMergeCommits: toNonMergeCommitSummaries(
        commits.nodes.map((node) => node?.commit),
      ),
    };
  }

  const parsed = branchItemSchema.safeParse(item);
  const comparison = parsed.success
    ? parsed.data.defaultBranchRef?.compare
    : null;
  return {
    pullRequest: null,
    nonMergeCommits: comparison
      ? toNonMergeCommitSummaries(comparison.commits.nodes)
      : null,
  };
};

const toNonMergeCommitSummaries = (
  commits: (GithubCommit | null | undefined)[],
): CommitSummary[] =>
  commits.flatMap((commit) =>
    commit && commit.parents.totalCount <= 1
      ? [{ oid: commit.oid, committedAt: commit.committedDate }]
      : [],
  );

const commitSchema = z.object({
  oid: z.string(),
  committedDate: z.string(),
  parents: z.object({ totalCount: z.number() }),
});

type GithubCommit = z.infer<typeof commitSchema>;

const pullRequestItemSchema = z.object({
  pullRequest: z
    .object({
      number: z.number(),
      title: z.string(),
      state: z.enum(["OPEN", "MERGED", "CLOSED"]),
      isDraft: z.boolean(),
      createdAt: z.string(),
      mergedAt: z.string().nullable(),
      additions: z.number(),
      deletions: z.number(),
      commits: z.object({
        nodes: z.array(z.object({ commit: commitSchema }).nullable()),
      }),
    })
    .nullable(),
});

const branchItemSchema = z.object({
  defaultBranchRef: z
    .object({
      compare: z
        .object({
          commits: z.object({ nodes: z.array(commitSchema.nullable()) }),
        })
        .nullable(),
    })
    .nullable(),
});

const responseSchema = z.object({
  data: z.record(z.unknown()).nullish(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
});
