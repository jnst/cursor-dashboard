import { useQuery } from "@tanstack/react-query";
import { fetchDashboard } from "~/lib/api-client";

export const DASHBOARD_REFETCH_INTERVAL_MS = 60_000;

export const useDashboard = () =>
  useQuery({
    queryKey: ["dashboard"],
    queryFn: fetchDashboard,
    refetchInterval: DASHBOARD_REFETCH_INTERVAL_MS,
  });
