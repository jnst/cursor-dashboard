import type {
  ApiErrorCode,
  DashboardWarning,
  GithubErrorReason,
  PullRequestSummary,
  RunStatus,
} from "./dashboard-types";
import type { BoardColumn, BoardReason } from "./resolve-agent-board-state";

export type Tone = "running" | "success" | "warning" | "danger" | "muted";

export const BOARD_COLUMNS: readonly BoardColumn[] = [
  "running",
  "waiting",
  "done",
];

export const BOARD_COLUMN_LABELS: Record<BoardColumn, string> = {
  running: "実行中",
  waiting: "対応待ち",
  done: "完了",
};

export const BOARD_COLUMN_TONES: Record<BoardColumn, Tone> = {
  running: "running",
  waiting: "warning",
  done: "success",
};

export const BOARD_COLUMN_EMPTY_LABELS: Record<BoardColumn, string> = {
  running: "いま動いているエージェントはありません",
  waiting: "対応が必要なエージェントはありません",
  done: "完了したエージェントはまだありません",
};

export const BOARD_REASON_LABELS: Record<BoardReason, string> = {
  run_creating: "起動中",
  run_running: "作業中",
  run_waiting_background: "バックグラウンド処理の完了待ち",
  run_error: "エラーで停止",
  run_cancelled: "キャンセルされたまま",
  run_expired: "期限切れで終了",
  pull_request_open: "PR のレビュー・マージ待ち",
  pull_request_draft: "ドラフト PR の確認待ち",
  pull_request_unknown: "PR の状態を取得できていません",
  reply_without_pull_request: "返信の確認待ち（PR なし）",
  runs_unknown: "run を取得できていません",
  archived: "アーカイブ済み",
  pull_request_merged: "PR マージ済み",
  pull_request_closed: "PR クローズ済み",
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  CREATING: "起動中",
  RUNNING: "実行中",
  WAITING_FOR_BACKGROUND_WORK: "バックグラウンド処理待ち",
  FINISHED: "完了",
  ERROR: "エラー",
  CANCELLED: "キャンセル",
  EXPIRED: "期限切れ",
  UNKNOWN: "不明",
};

export const RUN_STATUS_TONES: Record<RunStatus, Tone> = {
  CREATING: "running",
  RUNNING: "running",
  WAITING_FOR_BACKGROUND_WORK: "running",
  FINISHED: "success",
  ERROR: "danger",
  CANCELLED: "muted",
  EXPIRED: "muted",
  UNKNOWN: "muted",
};

export const WARNING_LABELS: Record<DashboardWarning, string> = {
  github_partially_loaded:
    "一部のブランチや PR の情報を GitHub から取得できませんでした（権限がない、またはブランチが削除済み）。コミット数と PR 数は実際より少ない可能性があります。",
  agent_list_truncated:
    "エージェントが多いため、作成が新しいものから一部だけを対象にしています。",
  agent_details_capped:
    "対象のエージェントが多いため、一部は run と PR の情報を取得していません。",
  cursor_rate_limited:
    "Cursor API のレート制限に達したため、一部の情報が古いか未取得です。次の更新で取得し直します。",
  agent_details_failed:
    "一部のエージェントで run の取得に失敗しました。次の更新で取得し直します。",
};

export const GITHUB_ERROR_LABELS: Record<GithubErrorReason, string> = {
  unauthorized:
    "GITHUB_TOKEN が無効です。コミット数と PR の状態を表示できません。",
  rate_limited:
    "GitHub API のレート制限に達しました。コミット数と PR の状態は次の更新で取得し直します。",
  unavailable:
    "GitHub から情報を取得できませんでした。コミット数と PR の状態は次の更新で取得し直します。",
  no_readable_repository:
    "GITHUB_TOKEN で対象のリポジトリを読めません。トークンの権限（Contents と Pull requests の読み取り）を確認してください。",
};

export const GITHUB_NOT_CONFIGURED_LABEL =
  "GITHUB_TOKEN が未設定です。コミット数と PR の状態は表示できません。PR がオープンかマージ済みかを判定できないため、PR のあるエージェントは「対応待ち」に入ります。";

export const SAMPLE_DATA_LABEL =
  "サンプルデータを表示しています。実際のエージェントではありません。CLOUD_AGENTS_API_KEY に Cursor の API キーを設定すると、自分のエージェントが表示されます。";

const API_ERROR_LABELS: Record<ApiErrorCode, string> = {
  cursor_unauthorized:
    "Cursor API に拒否されました。CLOUD_AGENTS_API_KEY の値を確認してください。",
  cursor_rate_limited:
    "Cursor API のレート制限に達しました。しばらくすると自動で取得し直します。",
  cursor_unavailable:
    "Cursor API から情報を取得できませんでした。しばらくすると自動で取得し直します。",
  not_found: "対象が見つかりませんでした。",
  invalid_request: "リクエストが正しくありません。",
};

const UNEXPECTED_ERROR_LABEL =
  "情報を取得できませんでした。しばらくすると自動で取得し直します。";

export const getApiErrorLabel = (code: ApiErrorCode | null): string =>
  code ? API_ERROR_LABELS[code] : UNEXPECTED_ERROR_LABEL;

export interface PullRequestDisplay {
  label: string;
  tone: Tone;
}

export const getPullRequestDisplay = (
  pullRequest: Pick<PullRequestSummary, "state" | "isDraft"> | null,
): PullRequestDisplay => {
  if (!pullRequest) return { label: "状態不明", tone: "muted" };
  if (pullRequest.state === "MERGED")
    return { label: "Merged", tone: "success" };
  if (pullRequest.state === "CLOSED")
    return { label: "Closed", tone: "danger" };
  return pullRequest.isDraft
    ? { label: "Draft", tone: "muted" }
    : { label: "Open", tone: "running" };
};

export const getAgentDisplayName = (name: string): string =>
  name.trim() || "（名前なし）";
