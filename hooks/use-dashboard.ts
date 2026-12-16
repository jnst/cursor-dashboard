import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  fetchDashboard,
  fetchDashboardByManualRefresh,
} from "~/lib/api-client";
import { AUTO_REFRESH_INTERVAL_MS } from "~/lib/refresh-policy";

const DASHBOARD_QUERY_KEY = ["dashboard"];

export const useDashboard = () => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: DASHBOARD_QUERY_KEY,
    queryFn: fetchDashboard,
    refetchInterval: AUTO_REFRESH_INTERVAL_MS,
  });

  const refreshManually = useCallback(
    () =>
      queryClient.prefetchQuery({
        queryKey: DASHBOARD_QUERY_KEY,
        queryFn: fetchDashboardByManualRefresh,
        staleTime: 0,
      }),
    [queryClient],
  );

  return { ...query, refreshManually };
};
