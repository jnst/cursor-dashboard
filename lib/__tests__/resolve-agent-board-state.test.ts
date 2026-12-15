import { describe, expect, it } from "vitest";
import type { RunStatus } from "../dashboard-types";
import {
  isActiveRunStatus,
  resolveAgentBoardState,
} from "../resolve-agent-board-state";
import {
  createAgent,
  createBranch,
  createPullRequest,
  createRun,
} from "./helpers/factories";

describe("isActiveRunStatus", () => {
  it.each<[string, RunStatus, boolean]>([
    ["起動中", "CREATING", true],
    ["作業中", "RUNNING", true],
    ["バックグラウンド処理の完了待ち", "WAITING_FOR_BACKGROUND_WORK", true],
    ["正常終了", "FINISHED", false],
    ["エラー終了", "ERROR", false],
    ["キャンセル", "CANCELLED", false],
    ["期限切れ", "EXPIRED", false],
    ["未知の状態", "UNKNOWN", false],
  ])(
    "%s の run は、実行中かどうかを正しく判定する",
    (_label, status, expected) => {
      expect(isActiveRunStatus(status)).toBe(expected);
    },
  );
});

describe("resolveAgentBoardState", () => {
  describe("完了", () => {
    it("アーカイブされたエージェントは、PR がオープンのままでも完了に置く", () => {
      const agent = createAgent({
        status: "ARCHIVED",
        branches: [createBranch()],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "done",
        reason: "archived",
      });
    });

    it("PR がマージされて止まっているエージェントは完了に置く", () => {
      const agent = createAgent({
        branches: [
          createBranch({ pullRequest: createPullRequest({ state: "MERGED" }) }),
        ],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "done",
        reason: "pull_request_merged",
      });
    });

    it("PR がマージされずに閉じられたエージェントは、クローズ済みとして完了に置く", () => {
      const agent = createAgent({
        branches: [
          createBranch({ pullRequest: createPullRequest({ state: "CLOSED" }) }),
        ],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "done",
        reason: "pull_request_closed",
      });
    });

    it("PR がマージ済みなら、そのあとの run がエラーで終わっていても完了のままにする", () => {
      const agent = createAgent({
        runsNewestFirst: [createRun({ status: "ERROR" })],
        branches: [
          createBranch({ pullRequest: createPullRequest({ state: "MERGED" }) }),
        ],
      });

      expect(resolveAgentBoardState(agent).column).toBe("done");
    });
  });

  describe("実行中", () => {
    it.each<[string, RunStatus, string]>([
      ["起動中", "CREATING", "run_creating"],
      ["作業中", "RUNNING", "run_running"],
      [
        "バックグラウンド処理の完了待ち",
        "WAITING_FOR_BACKGROUND_WORK",
        "run_waiting_background",
      ],
    ])(
      "動いているエージェントの最新の run が%sなら、実行中に置きその状態を理由にする",
      (_label, status, reason) => {
        const agent = createAgent({
          status: "ACTIVE",
          runsNewestFirst: [createRun({ status })],
        });

        expect(resolveAgentBoardState(agent)).toEqual({
          column: "running",
          reason,
        });
      },
    );

    it("動いているエージェントは、run をまだ取得できていなくても実行中に置く", () => {
      const agent = createAgent({
        status: "ACTIVE",
        runsState: "rate_limited",
        runsNewestFirst: [],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "running",
        reason: "run_running",
      });
    });

    it("エージェントが待機中と報告されていても、最新の run が動いていれば実行中に置く", () => {
      const agent = createAgent({
        status: "IDLE",
        runsNewestFirst: [createRun({ status: "RUNNING" })],
      });

      expect(resolveAgentBoardState(agent).column).toBe("running");
    });

    it("動いているエージェントは、PR がマージ済みでも実行中に置く", () => {
      const agent = createAgent({
        status: "ACTIVE",
        runsNewestFirst: [createRun({ status: "RUNNING" })],
        branches: [
          createBranch({ pullRequest: createPullRequest({ state: "MERGED" }) }),
        ],
      });

      expect(resolveAgentBoardState(agent).column).toBe("running");
    });
  });

  describe("対応待ち", () => {
    it.each<[string, RunStatus, string]>([
      ["エラー", "ERROR", "run_error"],
      ["キャンセル", "CANCELLED", "run_cancelled"],
      ["期限切れ", "EXPIRED", "run_expired"],
    ])(
      "最新の run が%sで終わったエージェントは、対応待ちに置きその終わり方を理由にする",
      (_label, status, reason) => {
        const agent = createAgent({ runsNewestFirst: [createRun({ status })] });

        expect(resolveAgentBoardState(agent)).toEqual({
          column: "waiting",
          reason,
        });
      },
    );

    it("最新の run がエラーで、PR がオープンのまま残っているときは、エラーを理由にする", () => {
      const agent = createAgent({
        runsNewestFirst: [createRun({ status: "ERROR" })],
        branches: [createBranch()],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "run_error",
      });
    });

    it("作業を終えて PR がオープンのまま残っているエージェントは、レビュー・マージ待ちとする", () => {
      const agent = createAgent({ branches: [createBranch()] });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "pull_request_open",
      });
    });

    it("オープンの PR がすべてドラフトなら、ドラフトの確認待ちとする", () => {
      const agent = createAgent({
        branches: [
          createBranch({ pullRequest: createPullRequest({ isDraft: true }) }),
        ],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "pull_request_draft",
      });
    });

    it("ドラフトとレビュー可能な PR が混ざっているときは、レビュー・マージ待ちとする", () => {
      const agent = createAgent({
        branches: [
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/1",
            pullRequest: createPullRequest({ isDraft: true }),
          }),
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/2",
            pullRequest: createPullRequest({ number: 2 }),
          }),
        ],
      });

      expect(resolveAgentBoardState(agent).reason).toBe("pull_request_open");
    });

    it("マージ済みの PR があっても、オープンの PR が 1 件でも残っていれば対応待ちに置く", () => {
      const agent = createAgent({
        branches: [
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/1",
            pullRequest: createPullRequest({ state: "MERGED" }),
          }),
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/2",
            pullRequest: createPullRequest({ number: 2 }),
          }),
        ],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "pull_request_open",
      });
    });

    it("PR の状態を GitHub から取得できていないエージェントは、完了とみなさず対応待ちに置く", () => {
      const agent = createAgent({
        branches: [createBranch({ pullRequest: null })],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "pull_request_unknown",
      });
    });

    it("マージ済みの PR と状態を取得できていない PR が混ざっているときは、完了とみなさない", () => {
      const agent = createAgent({
        branches: [
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/1",
            pullRequest: createPullRequest({ state: "MERGED" }),
          }),
          createBranch({
            prUrl: "https://github.com/example-org/example-app/pull/2",
            pullRequest: null,
          }),
        ],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "pull_request_unknown",
      });
    });

    it("PR を作らずに作業を終えたエージェントは、返信の確認待ちとする", () => {
      const agent = createAgent({
        branches: [createBranch({ prUrl: null, pullRequest: null })],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "reply_without_pull_request",
      });
    });

    it("止まっているエージェントの run を取得できていないときは、その旨を理由にする", () => {
      const agent = createAgent({
        runsState: "skipped_by_agent_limit",
        runsNewestFirst: [],
      });

      expect(resolveAgentBoardState(agent)).toEqual({
        column: "waiting",
        reason: "runs_unknown",
      });
    });
  });
});
