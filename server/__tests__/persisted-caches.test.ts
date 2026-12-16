import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createEmptyCaches,
  type PersistedCaches,
  readCachesOrEmpty,
  resolveCacheFilePathPerCredentials,
  writeCachesAtomically,
} from "../persisted-caches";

let directory: string;
let filePath: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "persisted-caches-"));
  filePath = join(directory, "nested", "cache.json");
});

afterEach(async () => {
  await rm(directory, { recursive: true });
});

const createFilledCaches = (): PersistedCaches => ({
  runsCache: new Map([
    [
      "bc-1",
      {
        agentUpdatedAt: "2026-11-14T01:00:00.000Z",
        latestRunId: "run-1",
        fetchedAtMs: 1,
        runsNewestFirst: [],
      },
    ],
  ]),
  mergedPullRequestCache: new Map([
    ["pr:a/b#1", { pullRequest: null, nonMergeCommits: [] }],
  ]),
  endedRunDetailCache: new Map([
    [
      "bc-1/run-1",
      {
        id: "run-1",
        status: "FINISHED",
        createdAt: "2026-11-14T01:00:00.000Z",
        updatedAt: "2026-11-14T01:30:00.000Z",
        durationMs: 1,
        result: "完了しました",
      },
    ],
  ]),
  latestDashboard: {
    fetchedAtMs: 2,
    data: {
      source: "live",
      generatedAt: "2026-11-14T03:00:00.000Z",
      windowDays: 7,
      agents: [],
      github: { state: "connected" },
      warnings: [],
    },
  },
});

describe("writeCachesAtomically / readCachesOrEmpty", () => {
  it("保存した内容を、そのまま読み戻せる", async () => {
    const caches = createFilledCaches();

    await writeCachesAtomically({ filePath, caches });

    await expect(readCachesOrEmpty(filePath)).resolves.toEqual(caches);
  });

  it("自分だけが読めるファイルとして保存し、一時ファイルを残さない", async () => {
    await writeCachesAtomically({ filePath, caches: createFilledCaches() });

    const { mode } = await stat(filePath);
    expect(mode & 0o777).toBe(0o600);
    await expect(readdir(dirname(filePath))).resolves.toEqual(["cache.json"]);
  });

  it("ファイルがなければ、空のキャッシュを返す", async () => {
    await expect(readCachesOrEmpty(filePath)).resolves.toEqual(
      createEmptyCaches(),
    );
  });

  it.each([
    ["壊れている", "{"],
    ["形式の版が違う", JSON.stringify({ version: 0 })],
    ["必要な項目がない", JSON.stringify({ version: 1 })],
  ])(
    "ファイルの中身が%sときは、空のキャッシュを返す",
    async (_label, content) => {
      const brokenPath = join(directory, "broken.json");
      await writeFile(brokenPath, content);

      await expect(readCachesOrEmpty(brokenPath)).resolves.toEqual(
        createEmptyCaches(),
      );
    },
  );
});

describe("resolveCacheFilePathPerCredentials", () => {
  it("キーが違えば別のファイルになり、ファイル名にキーそのものは含まれない", () => {
    const first = resolveCacheFilePathPerCredentials(["key-a", null]);
    const second = resolveCacheFilePathPerCredentials(["key-b", null]);

    expect(first).not.toBe(second);
    expect(first).not.toContain("key-a");
  });
});
