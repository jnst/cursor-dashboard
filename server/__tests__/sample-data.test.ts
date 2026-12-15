import { describe, expect, it } from "vitest";
import { buildBoard } from "~/lib/build-board";
import { buildSampleDashboard, buildSampleRunDetail } from "../sample-data";

const NOW = new Date("2026-11-14T03:00:00.000Z");

describe("buildSampleDashboard", () => {
  it("サンプルであることを示したうえで、実行中・対応待ち・完了のすべての列にエージェントが入るデータを返す", () => {
    const dashboard = buildSampleDashboard({ now: NOW });
    const board = buildBoard({ agents: dashboard.agents });

    expect(dashboard).toMatchObject({
      source: "sample",
      generatedAt: NOW.toISOString(),
      github: { state: "connected" },
      warnings: [],
    });
    expect(board.running.length).toBeGreaterThan(0);
    expect(board.waiting.length).toBeGreaterThan(0);
    expect(board.done.length).toBeGreaterThan(0);
  });

  it("サンプルのエージェントには、実在のエージェントを開くリンクを付けない", () => {
    const dashboard = buildSampleDashboard({ now: NOW });

    expect(dashboard.agents.every((agent) => agent.url === null)).toBe(true);
  });

  it("エージェントは更新が新しい順に並べる", () => {
    const updatedAts = buildSampleDashboard({ now: NOW }).agents.map(
      (agent) => agent.updatedAt,
    );

    expect(updatedAts).toEqual([...updatedAts].sort().reverse());
  });
});

describe("buildSampleRunDetail", () => {
  const dashboard = buildSampleDashboard({ now: NOW });
  const findRun = (status: string) => {
    for (const agent of dashboard.agents) {
      const run = agent.runsNewestFirst.find(
        (candidate) => candidate.status === status,
      );
      if (run) return { agentId: agent.id, run };
    }
    throw new Error(`サンプルに ${status} の run がない`);
  };

  it("正常に終わった run には、サンプルと分かる最終返信と所要時間を付ける", () => {
    const { agentId, run } = findRun("FINISHED");

    const detail = buildSampleRunDetail({ agentId, runId: run.id, now: NOW });

    expect(detail).toEqual({
      ...run,
      durationMs:
        new Date(run.updatedAt).getTime() - new Date(run.createdAt).getTime(),
      result: expect.stringContaining("（サンプル）"),
    });
  });

  it("エラーで終わった run には、所要時間だけを付け、最終返信は付けない", () => {
    const { agentId, run } = findRun("ERROR");

    const detail = buildSampleRunDetail({ agentId, runId: run.id, now: NOW });

    expect(detail?.durationMs).toBeGreaterThan(0);
    expect(detail?.result).toBeNull();
  });

  it("実行中の run には、所要時間も最終返信も付けない", () => {
    const { agentId, run } = findRun("RUNNING");

    const detail = buildSampleRunDetail({ agentId, runId: run.id, now: NOW });

    expect(detail).toMatchObject({ durationMs: null, result: null });
  });

  it.each([
    ["存在しないエージェント", "unknown-agent", "sample-agent-1-run-1"],
    ["別のエージェントの run", "sample-agent-2", "sample-agent-1-run-1"],
  ])(
    "%sを指定したときは、見つからないものとして扱う",
    (_label, agentId, runId) => {
      expect(buildSampleRunDetail({ agentId, runId, now: NOW })).toBeNull();
    },
  );
});
