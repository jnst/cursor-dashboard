import "server-only";
import { z } from "zod";
import type { AgentStatus, RunStatus } from "~/lib/dashboard-types";

const DEFAULT_BASE_URL = "https://api.cursor.com";
const TIMEOUT_ALLOWING_SLOW_AGENT_LIST_MS = 30_000;
const AGENTS_PAGE_SIZE = 100;
const RUNS_PAGE_SIZE = 20;

export type CursorApiErrorKind =
  | "unauthorized"
  | "rate_limited"
  | "not_found"
  | "unavailable";

export class CursorApiError extends Error {
  readonly kind: CursorApiErrorKind;

  constructor(kind: CursorApiErrorKind) {
    super(`Cursor API request failed: ${kind}`);
    this.name = "CursorApiError";
    this.kind = kind;
  }
}

export interface CursorAgent {
  id: string;
  name: string;
  status: AgentStatus;
  url: string | null;
  createdAt: string;
  updatedAt: string;
  latestRunId: string | null;
}

export interface CursorGitBranch {
  repoUrl: string;
  branch: string | null;
  prUrl: string | null;
}

export interface CursorRun {
  id: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  branches: CursorGitBranch[];
}

export interface CursorRunDetail extends CursorRun {
  durationMs: number | null;
  result: string | null;
}

export interface CursorAgentPage {
  items: CursorAgent[];
  nextCursor: string | null;
}

export interface CursorApiClient {
  listAgents: (input: { cursor: string | null }) => Promise<CursorAgentPage>;
  listRunsNewestFirst: (input: { agentId: string }) => Promise<CursorRun[]>;
  getRun: (input: {
    agentId: string;
    runId: string;
  }) => Promise<CursorRunDetail>;
}

interface CreateCursorApiClientInput {
  apiKey: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export const createCursorApiClient = ({
  apiKey,
  baseUrl = DEFAULT_BASE_URL,
  fetchFn = fetch,
}: CreateCursorApiClientInput): CursorApiClient => {
  const request = async <TOutput>({
    path,
    searchParams,
    schema,
  }: {
    path: string;
    searchParams?: Record<string, string>;
    schema: z.ZodType<TOutput, z.ZodTypeDef, unknown>;
  }): Promise<TOutput> => {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      url.searchParams.set(key, value);
    }

    let response: Response;
    try {
      response = await fetchFn(url, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_ALLOWING_SLOW_AGENT_LIST_MS),
      });
    } catch {
      throw new CursorApiError("unavailable");
    }
    if (!response.ok) {
      throw new CursorApiError(resolveErrorKind(response.status));
    }

    const body: unknown = await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new CursorApiError("unavailable");
    }
    return parsed.data;
  };

  return {
    listAgents: ({ cursor }) =>
      request({
        path: "/v1/agents",
        searchParams: {
          limit: String(AGENTS_PAGE_SIZE),
          includeArchived: "true",
          ...(cursor ? { cursor } : {}),
        },
        schema: agentPageSchema,
      }),
    listRunsNewestFirst: async ({ agentId }) => {
      const page = await request({
        path: `/v1/agents/${encodeURIComponent(agentId)}/runs`,
        searchParams: { limit: String(RUNS_PAGE_SIZE) },
        schema: runPageSchema,
      });
      return sortByCreatedAtDesc(page.items);
    },
    getRun: ({ agentId, runId }) =>
      request({
        path: `/v1/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}`,
        schema: runDetailSchema,
      }),
  };
};

const sortByCreatedAtDesc = (runs: CursorRun[]): CursorRun[] =>
  [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

const resolveErrorKind = (httpStatus: number): CursorApiErrorKind => {
  if (httpStatus === 401 || httpStatus === 403) return "unauthorized";
  if (httpStatus === 404) return "not_found";
  if (httpStatus === 429) return "rate_limited";
  return "unavailable";
};

const AGENT_STATUSES: readonly AgentStatus[] = ["ACTIVE", "IDLE", "ARCHIVED"];
const RUN_STATUSES: readonly RunStatus[] = [
  "CREATING",
  "RUNNING",
  "WAITING_FOR_BACKGROUND_WORK",
  "FINISHED",
  "ERROR",
  "CANCELLED",
  "EXPIRED",
];

const sortableUtcIsoDateSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)))
  .transform((value) => new Date(value).toISOString());

const agentStatusSchema = z
  .string()
  .transform(
    (value): AgentStatus =>
      AGENT_STATUSES.find((status) => status === value) ?? "UNKNOWN",
  );

const runStatusSchema = z
  .string()
  .transform(
    (value): RunStatus =>
      RUN_STATUSES.find((status) => status === value) ?? "UNKNOWN",
  );

const agentSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().optional(),
    status: agentStatusSchema,
    url: z.string().optional(),
    createdAt: sortableUtcIsoDateSchema,
    updatedAt: sortableUtcIsoDateSchema.optional(),
    latestRunId: z.string().optional(),
  })
  .transform(
    (agent): CursorAgent => ({
      id: agent.id,
      name: agent.name ?? "",
      status: agent.status,
      url: agent.url ?? null,
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt ?? agent.createdAt,
      latestRunId: agent.latestRunId ?? null,
    }),
  );

const agentPageSchema = z
  .object({
    items: z.array(agentSchema),
    nextCursor: z.string().optional(),
  })
  .transform(
    (page): CursorAgentPage => ({
      items: page.items,
      nextCursor: page.nextCursor ?? null,
    }),
  );

const gitBranchSchema = z
  .object({
    repoUrl: z.string(),
    branch: z.string().optional(),
    prUrl: z.string().optional(),
  })
  .transform(
    (branch): CursorGitBranch => ({
      repoUrl: branch.repoUrl,
      branch: branch.branch ?? null,
      prUrl: branch.prUrl ?? null,
    }),
  );

const runFields = {
  id: z.string().min(1),
  status: runStatusSchema,
  createdAt: sortableUtcIsoDateSchema,
  updatedAt: sortableUtcIsoDateSchema.optional(),
  git: z.object({ branches: z.array(gitBranchSchema).optional() }).optional(),
};

const runSchema = z.object(runFields).transform(
  (run): CursorRun => ({
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt ?? run.createdAt,
    branches: run.git?.branches ?? [],
  }),
);

const runPageSchema = z.object({ items: z.array(runSchema) });

const runDetailSchema = z
  .object({
    ...runFields,
    durationMs: z.number().optional(),
    result: z.string().optional(),
  })
  .transform(
    (run): CursorRunDetail => ({
      id: run.id,
      status: run.status,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt ?? run.createdAt,
      branches: run.git?.branches ?? [],
      durationMs: run.durationMs ?? null,
      result: run.result ?? null,
    }),
  );
