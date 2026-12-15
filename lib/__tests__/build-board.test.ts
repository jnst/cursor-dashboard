import { describe, expect, it } from "vitest";
import { buildBoard } from "../build-board";
import {
  createAgent,
  createBranch,
  createPullRequest,
  createRun,
} from "./helpers/factories";

describe("buildBoard", () => {
  it("エージェントを実行中・対応待ち・完了の列に振り分け、列の中では渡された順を保つ", () => {
    const running = createAgent({
      id: "running",
      status: "ACTIVE",
      runsNewestFirst: [createRun({ status: "RUNNING" })],
    });
    const waitingNewer = createAgent({ id: "waiting-newer" });
    const done = createAgent({
      id: "done",
      branches: [
        createBranch({ pullRequest: createPullRequest({ state: "MERGED" }) }),
      ],
    });
    const waitingOlder = createAgent({
      id: "waiting-older",
      runsNewestFirst: [createRun({ status: "ERROR" })],
    });

    const board = buildBoard({
      agents: [running, waitingNewer, done, waitingOlder],
    });

    expect(board).toEqual({
      running: [{ agent: running, reason: "run_running" }],
      waiting: [
        { agent: waitingNewer, reason: "reply_without_pull_request" },
        { agent: waitingOlder, reason: "run_error" },
      ],
      done: [{ agent: done, reason: "pull_request_merged" }],
    });
  });

  it("エージェントが 1 件もなければ、すべての列が空になる", () => {
    expect(buildBoard({ agents: [] })).toEqual({
      running: [],
      waiting: [],
      done: [],
    });
  });
});
