"use client";

import clsx from "clsx";
import { useState } from "react";
import type { Board, BoardItem } from "~/lib/build-board";
import {
  BOARD_COLUMN_EMPTY_LABELS,
  BOARD_COLUMN_LABELS,
  BOARD_COLUMN_TONES,
  BOARD_COLUMNS,
} from "~/lib/display";
import type { BoardColumn } from "~/lib/resolve-agent-board-state";
import { AgentCard } from "./AgentCard";
import { RuleNotes } from "./RuleNotes";

const COLLAPSED_DONE_COUNT = 5;

interface AgentBoardProps {
  board: Board;
  now: Date;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
}

export function AgentBoard({
  board,
  now,
  selectedAgentId,
  onSelectAgent,
}: AgentBoardProps) {
  return (
    <section className="section" aria-labelledby="board-heading">
      <div className="section__header">
        <h2 id="board-heading" className="section__title">
          エージェントの状況
        </h2>
        <RuleNotes />
      </div>
      <div className="board">
        {BOARD_COLUMNS.map((column) => (
          <BoardColumnSection
            key={column}
            column={column}
            items={board[column]}
            now={now}
            selectedAgentId={selectedAgentId}
            onSelectAgent={onSelectAgent}
          />
        ))}
      </div>
    </section>
  );
}

interface BoardColumnSectionProps {
  column: BoardColumn;
  items: BoardItem[];
  now: Date;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
}

function BoardColumnSection({
  column,
  items,
  now,
  selectedAgentId,
  onSelectAgent,
}: BoardColumnSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isCollapsible =
    column === "done" && items.length > COLLAPSED_DONE_COUNT;
  const visibleItems =
    isCollapsible && !isExpanded ? items.slice(0, COLLAPSED_DONE_COUNT) : items;

  return (
    <div className="column" data-column={column}>
      <h3 className="column__header">
        <span
          className={clsx(
            "column__label",
            `tone-${BOARD_COLUMN_TONES[column]}`,
          )}
        >
          {BOARD_COLUMN_LABELS[column]}
        </span>
        <span className="column__count">{items.length}</span>
      </h3>
      {items.length === 0 && (
        <p className="empty">{BOARD_COLUMN_EMPTY_LABELS[column]}</p>
      )}
      {visibleItems.map((item) => (
        <AgentCard
          key={item.agent.id}
          item={item}
          column={column}
          now={now}
          isSelected={item.agent.id === selectedAgentId}
          onSelect={onSelectAgent}
        />
      ))}
      {isCollapsible && (
        <button
          type="button"
          className="button button--ghost"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "折りたたむ" : `すべて表示（${items.length} 件）`}
        </button>
      )}
    </div>
  );
}
