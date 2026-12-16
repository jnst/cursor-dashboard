import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardData } from "~/lib/dashboard-types";
import type { CursorRunDetail } from "../cursor-api";
import type { PersistedCaches } from "../persisted-caches";

const { buildDashboardMock, getRunMock, envMock, writeCachesMock, fakeFile } =
  vi.hoisted(() => ({
    writeCachesMock: vi.fn(),
    fakeFile: { content: null as PersistedCaches | null },
    buildDashboardMock: vi.fn(),
    getRunMock: vi.fn(),
    envMock: { cloudAgentsApiKey: null as string | null },
  }));

vi.mock("../dashboard", () => ({
  WINDOW_DAYS: 7,
  buildDashboard: buildDashboardMock,
}));
vi.mock("../cursor-api", () => ({
  createCursorApiClient: () => ({ getRun: getRunMock }),
}));
vi.mock("../persisted-caches", async (importOriginal) => {
  const original = await importOriginal<typeof import("../persisted-caches")>();
  return {
    ...original,
    readCachesOrEmpty: async () =>
      fakeFile.content ?? original.createEmptyCaches(),
    writeCachesAtomically: writeCachesMock,
  };
});
vi.mock("../env", () => ({
  getServerEnv: () => ({
    cloudAgentsApiKey: envMock.cloudAgentsApiKey,
    cloudAgentsApiBaseUrlOverride: null,
    githubToken: "test-github-token",
  }),
}));

const NOW = new Date("2026-11-14T03:00:00.000Z");
const laterBy = (ms: number) => new Date(NOW.getTime() + ms);

const automatic = (now: Date) => ({ now, isManualRefresh: false });
const manual = (now: Date) => ({ now, isManualRefresh: true });

const createDashboard = (generatedAt: Date): DashboardData => ({
  source: "live",
  generatedAt: generatedAt.toISOString(),
  windowDays: 7,
  agents: [],
  github: { state: "connected" },
  warnings: [],
});

const createRunDetail = (
  overrides: Partial<CursorRunDetail> = {},
): CursorRunDetail => ({
  id: "run-1",
  status: "FINISHED",
  createdAt: "2026-11-14T01:00:00.000Z",
  updatedAt: "2026-11-14T01:30:00.000Z",
  branches: [],
  durationMs: 1_800_000,
  result: "完了しました",
  ...overrides,
});

const restartServiceKeepingFile = async () => {
  vi.resetModules();
  return import("../dashboard-service");
};

const loadServiceWithEmptyCache = async () => {
  fakeFile.content = null;
  return restartServiceKeepingFile();
};

beforeEach(() => {
  vi.clearAllMocks();
  envMock.cloudAgentsApiKey = "test-key";
  writeCachesMock.mockImplementation(
    async ({ caches }: { caches: PersistedCaches }) => {
      fakeFile.content = structuredClone(caches);
    },
  );
  buildDashboardMock.mockImplementation(async ({ now }: { now: Date }) =>
    createDashboard(now),
  );
});

describe("loadDashboard", () => {
  it("Cursor の API キーが未設定のときは、Cursor を呼ばずにサンプルデータを返す", async () => {
    envMock.cloudAgentsApiKey = null;
    const { loadDashboard } = await loadServiceWithEmptyCache();

    const dashboard = await loadDashboard(automatic(NOW));

    expect(dashboard.source).toBe("sample");
    expect(buildDashboardMock).not.toHaveBeenCalled();
  });

  it("API キーがあるときは、実データを組み立てて返す", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();

    const dashboard = await loadDashboard(automatic(NOW));

    expect(dashboard).toEqual(createDashboard(NOW));
    expect(buildDashboardMock).toHaveBeenCalledWith(
      expect.objectContaining({ githubToken: "test-github-token", now: NOW }),
    );
  });

  it("自動更新では、前回の取得から 4 分 30 秒たつ直前まで前回の結果を返す", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();
    await loadDashboard(automatic(NOW));

    const dashboard = await loadDashboard(automatic(laterBy(269_999)));

    expect(dashboard).toEqual(createDashboard(NOW));
    expect(buildDashboardMock).toHaveBeenCalledTimes(1);
  });

  it("5 分ごとの自動更新が少し早く届いても、取得し直す", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();
    await loadDashboard(automatic(NOW));
    const slightlyBeforeFiveMinutes = laterBy(5 * 60_000 - 20);

    const dashboard = await loadDashboard(automatic(slightlyBeforeFiveMinutes));

    expect(dashboard).toEqual(createDashboard(slightlyBeforeFiveMinutes));
  });

  it("手動の更新では、15 秒たっていれば取得し直す", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();
    await loadDashboard(automatic(NOW));

    await loadDashboard(manual(laterBy(14_999)));
    expect(buildDashboardMock).toHaveBeenCalledTimes(1);

    const dashboard = await loadDashboard(manual(laterBy(15_000)));
    expect(dashboard).toEqual(createDashboard(laterBy(15_000)));
  });

  it("サーバーを再起動しても、保存した結果が新しければ Cursor を呼ばない", async () => {
    const beforeRestart = await loadServiceWithEmptyCache();
    await beforeRestart.loadDashboard(automatic(NOW));
    const afterRestart = await restartServiceKeepingFile();

    const dashboard = await afterRestart.loadDashboard(
      automatic(laterBy(60_000)),
    );

    expect(dashboard).toEqual(createDashboard(NOW));
    expect(buildDashboardMock).toHaveBeenCalledTimes(1);
  });

  it("保存に失敗しても、取得した結果は返す", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    writeCachesMock.mockRejectedValueOnce(new Error("disk full"));
    const { loadDashboard } = await loadServiceWithEmptyCache();

    await expect(loadDashboard(automatic(NOW))).resolves.toEqual(
      createDashboard(NOW),
    );
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("取得中に重ねて要求が来たときは、1 回の取得にまとめる", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();

    const [first, second] = await Promise.all([
      loadDashboard(automatic(NOW)),
      loadDashboard(automatic(laterBy(1))),
    ]);

    expect(buildDashboardMock).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it("取得に失敗したときは失敗を覚えず、次の要求で取得し直す", async () => {
    const { loadDashboard } = await loadServiceWithEmptyCache();
    buildDashboardMock.mockRejectedValueOnce(new Error("boom"));

    await expect(loadDashboard(automatic(NOW))).rejects.toThrow("boom");
    const dashboard = await loadDashboard(automatic(laterBy(1)));

    expect(dashboard).toEqual(createDashboard(laterBy(1)));
  });
});

describe("loadRunDetail", () => {
  const input = { agentId: "bc-1", runId: "run-1", now: NOW };

  it("Cursor の API キーが未設定のときは、Cursor を呼ばずにサンプルの run を返す", async () => {
    envMock.cloudAgentsApiKey = null;
    const { loadRunDetail } = await loadServiceWithEmptyCache();

    const detail = await loadRunDetail({
      agentId: "sample-agent-1",
      runId: "sample-agent-1-run-1",
      now: NOW,
    });

    expect(detail?.id).toBe("sample-agent-1-run-1");
    expect(getRunMock).not.toHaveBeenCalled();
  });

  it("run の状態・時刻・所要時間・最終返信だけを返し、ブランチの情報は返さない", async () => {
    getRunMock.mockResolvedValue(createRunDetail());
    const { loadRunDetail } = await loadServiceWithEmptyCache();

    const detail = await loadRunDetail(input);

    expect(getRunMock).toHaveBeenCalledWith({
      agentId: "bc-1",
      runId: "run-1",
    });
    expect(detail).toEqual({
      id: "run-1",
      status: "FINISHED",
      createdAt: "2026-11-14T01:00:00.000Z",
      updatedAt: "2026-11-14T01:30:00.000Z",
      durationMs: 1_800_000,
      result: "完了しました",
    });
  });

  it.each([
    ["正常終了", "FINISHED"],
    ["エラー終了", "ERROR"],
    ["キャンセル", "CANCELLED"],
    ["期限切れ", "EXPIRED"],
  ] as const)(
    "%sした run は内容が変わらないので、2 回目からは Cursor を呼ばない",
    async (_label, status) => {
      getRunMock.mockResolvedValue(createRunDetail({ status }));
      const { loadRunDetail } = await loadServiceWithEmptyCache();

      await loadRunDetail(input);
      await loadRunDetail(input);

      expect(getRunMock).toHaveBeenCalledTimes(1);
    },
  );

  it("サーバーを再起動しても、終了した run の詳細は Cursor を呼ばずに返す", async () => {
    getRunMock.mockResolvedValue(createRunDetail());
    const beforeRestart = await loadServiceWithEmptyCache();
    await beforeRestart.loadRunDetail(input);
    const afterRestart = await restartServiceKeepingFile();

    const detail = await afterRestart.loadRunDetail(input);

    expect(detail?.result).toBe("完了しました");
    expect(getRunMock).toHaveBeenCalledTimes(1);
  });

  it("実行中の run は内容が変わるので、毎回 Cursor から取得する", async () => {
    getRunMock.mockResolvedValue(createRunDetail({ status: "RUNNING" }));
    const { loadRunDetail } = await loadServiceWithEmptyCache();

    await loadRunDetail(input);
    await loadRunDetail(input);

    expect(getRunMock).toHaveBeenCalledTimes(2);
  });

  it("同じ run の ID でも、エージェントが違えば別の run として扱う", async () => {
    getRunMock.mockResolvedValue(createRunDetail());
    const { loadRunDetail } = await loadServiceWithEmptyCache();

    await loadRunDetail(input);
    await loadRunDetail({ ...input, agentId: "bc-2" });

    expect(getRunMock).toHaveBeenCalledTimes(2);
  });

  it("覚えておく run が 300 件を超えたら、古いものから忘れる", async () => {
    getRunMock.mockImplementation(async ({ runId }: { runId: string }) =>
      createRunDetail({ id: runId }),
    );
    const { loadRunDetail } = await loadServiceWithEmptyCache();
    for (let index = 0; index <= 300; index += 1) {
      await loadRunDetail({ ...input, runId: `run-${index}` });
    }
    getRunMock.mockClear();

    await loadRunDetail({ ...input, runId: "run-300" });
    await loadRunDetail({ ...input, runId: "run-0" });

    expect(getRunMock.mock.calls).toEqual([
      [{ agentId: "bc-1", runId: "run-0" }],
    ]);
  });
});
