"use client";

import { useCallback, useMemo, useState } from "react";
import { useDashboard } from "~/hooks/use-dashboard";
import { useNow } from "~/hooks/use-now";
import { ApiRequestError } from "~/lib/api-client";
import { buildBoard } from "~/lib/build-board";
import { buildDailyOutputsOldestFirst } from "~/lib/build-daily-outputs";
import { buildDayTimeline } from "~/lib/build-day-timeline";
import { buildNotices } from "~/lib/build-notices";
import type { DashboardData } from "~/lib/dashboard-types";
import { getApiErrorLabel } from "~/lib/display";
import { formatDayLabel } from "~/lib/format";
import { resolveAgentBoardState } from "~/lib/resolve-agent-board-state";
import { AgentBoard } from "./AgentBoard";
import { AgentDetailPanel } from "./AgentDetailPanel";
import { DashboardHeader } from "./DashboardHeader";
import { DayTimelineSection } from "./DayTimelineSection";
import { NoticeList } from "./NoticeList";
import { OutputStats } from "./OutputStats";

const NOW_INTERVAL_MS = 30_000;
const OUTPUT_DAY_COUNT = 7;
const TODAY_INDEX = OUTPUT_DAY_COUNT - 1;

export function DashboardScreen() {
  const now = useNow({ intervalMs: NOW_INTERVAL_MS });
  const { data, isPending, isError, error, isFetching, refreshManually } =
    useDashboard();
  const errorCode = error instanceof ApiRequestError ? error.code : null;

  const handleRefresh = useCallback(() => {
    void refreshManually();
  }, [refreshManually]);

  return (
    <main className="page">
      <DashboardHeader
        generatedAt={data ? new Date(data.generatedAt) : null}
        windowDays={data?.windowDays ?? null}
        isFetching={isFetching}
        onRefresh={handleRefresh}
      />
      {isPending && <p className="empty">読み込み中…</p>}
      {!data && isError && (
        <p className="notice notice--danger" role="alert">
          {getApiErrorLabel(errorCode)}
        </p>
      )}
      {data && (
        <DashboardContent
          data={data}
          now={now}
          refetchError={isError ? { code: errorCode } : null}
        />
      )}
    </main>
  );
}

interface DashboardContentProps {
  data: DashboardData;
  now: Date;
  refetchError: { code: ApiRequestError["code"] } | null;
}

type FollowLatestRun = null;

interface Selection {
  agentId: string;
  runId: string | FollowLatestRun;
}

function DashboardContent({ data, now, refetchError }: DashboardContentProps) {
  const [selectedDayIndex, setSelectedDayIndex] = useState(TODAY_INDEX);
  const [selection, setSelection] = useState<Selection | null>(null);

  const board = useMemo(
    () => buildBoard({ agents: data.agents }),
    [data.agents],
  );
  const notices = buildNotices({ data, refetchError });
  const dailyOutputsOldestFirst = useMemo(
    () =>
      buildDailyOutputsOldestFirst({
        agents: data.agents,
        now,
        dayCount: OUTPUT_DAY_COUNT,
        isGithubConnected: data.github.state === "connected",
      }),
    [data.agents, data.github.state, now],
  );
  const selectedDay = dailyOutputsOldestFirst[selectedDayIndex]?.dayStart;
  const timeline = useMemo(
    () =>
      selectedDay
        ? buildDayTimeline({ agents: data.agents, dayStart: selectedDay, now })
        : null,
    [data.agents, selectedDay, now],
  );

  const selectedAgent = selection
    ? data.agents.find((agent) => agent.id === selection.agentId)
    : undefined;
  const selectedRunId =
    selectedAgent?.runsNewestFirst.find((run) => run.id === selection?.runId)
      ?.id ??
    selectedAgent?.runsNewestFirst[0]?.id ??
    null;

  const handleSelectAgent = useCallback((agentId: string) => {
    setSelection((current) =>
      current?.agentId === agentId ? null : { agentId, runId: null },
    );
  }, []);
  const handleSelectRun = useCallback((runId: string) => {
    setSelection((current) => (current ? { ...current, runId } : current));
  }, []);
  const handleClose = useCallback(() => setSelection(null), []);

  return (
    <>
      <NoticeList notices={notices} />
      <OutputStats
        dailyOutputsOldestFirst={dailyOutputsOldestFirst}
        selectedIndex={selectedDayIndex}
        now={now}
        onSelectDay={setSelectedDayIndex}
      />
      {timeline && selectedDay && (
        <DayTimelineSection
          timeline={timeline}
          dayLabel={formatDayLabel({ day: selectedDay, now })}
          selectedRunId={selectedRunId}
          onSelectRun={setSelection}
        />
      )}
      <AgentBoard
        board={board}
        now={now}
        selectedAgentId={selectedAgent?.id ?? null}
        onSelectAgent={handleSelectAgent}
      />
      {selectedAgent && (
        <AgentDetailPanel
          key={selectedAgent.id}
          agent={selectedAgent}
          boardState={resolveAgentBoardState(selectedAgent)}
          selectedRunId={selectedRunId}
          now={now}
          onSelectRun={handleSelectRun}
          onClose={handleClose}
        />
      )}
    </>
  );
}
