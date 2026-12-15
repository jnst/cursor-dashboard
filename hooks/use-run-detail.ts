import { useQuery } from "@tanstack/react-query";
import { fetchRunDetail } from "~/lib/api-client";
import type { RunStatus } from "~/lib/dashboard-types";

interface UseRunDetailInput {
  agentId: string;
  runId: string | null;
  refetchOnStatus: RunStatus | null;
  refetchOnUpdatedAt: string | null;
}

export const useRunDetail = ({
  agentId,
  runId,
  refetchOnStatus,
  refetchOnUpdatedAt,
}: UseRunDetailInput) =>
  useQuery({
    queryKey: [
      "run-detail",
      agentId,
      runId,
      refetchOnStatus,
      refetchOnUpdatedAt,
    ],
    queryFn: () => fetchRunDetail({ agentId, runId: runId ?? "" }),
    enabled: runId !== null,
  });
