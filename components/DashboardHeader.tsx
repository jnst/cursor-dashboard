import { formatClock } from "~/lib/format";
import { AUTO_REFRESH_INTERVAL_MINUTES } from "~/lib/refresh-policy";

interface DashboardHeaderProps {
  generatedAt: Date | null;
  windowDays: number | null;
  isFetching: boolean;
  onRefresh: () => void;
}

export function DashboardHeader({
  generatedAt,
  windowDays,
  isFetching,
  onRefresh,
}: DashboardHeaderProps) {
  return (
    <header className="header">
      <div>
        <h1 className="header__title">Cursor Dashboard</h1>
        <p className="header__subtitle">
          Cursor クラウドエージェントの進行状況とアウトプット
          {windowDays !== null &&
            `（実行中、または直近 ${windowDays} 日間に更新されたエージェント）`}
        </p>
      </div>
      <div className="header__actions">
        {generatedAt && (
          <span className="header__updated">
            {formatClock(generatedAt)} 時点 ・ {AUTO_REFRESH_INTERVAL_MINUTES}{" "}
            分ごとに自動更新
          </span>
        )}
        <button
          type="button"
          className="button"
          onClick={onRefresh}
          disabled={isFetching}
        >
          {isFetching ? "更新中…" : "更新"}
        </button>
      </div>
    </header>
  );
}
