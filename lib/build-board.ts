import type { AgentSummary } from "./dashboard-types";
import {
  type BoardColumn,
  type BoardReason,
  resolveAgentBoardState,
} from "./resolve-agent-board-state";

export interface BoardItem {
  agent: AgentSummary;
  reason: BoardReason;
}

export type Board = Record<BoardColumn, BoardItem[]>;

export const buildBoard = ({ agents }: { agents: AgentSummary[] }): Board => {
  const board: Board = { running: [], waiting: [], done: [] };
  for (const agent of agents) {
    const { column, reason } = resolveAgentBoardState(agent);
    board[column].push({ agent, reason });
  }
  return board;
};
