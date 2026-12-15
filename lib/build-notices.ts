import type { ApiErrorCode, DashboardData } from "./dashboard-types";
import {
  GITHUB_ERROR_LABELS,
  GITHUB_NOT_CONFIGURED_LABEL,
  getApiErrorLabel,
  SAMPLE_DATA_LABEL,
  WARNING_LABELS,
} from "./display";

export interface Notice {
  id: string;
  tone: "info" | "warning" | "danger";
  message: string;
}

interface BuildNoticesInput {
  data: Pick<DashboardData, "source" | "github" | "warnings">;
  refetchError: { code: ApiErrorCode | null } | null;
}

export const buildNotices = ({
  data,
  refetchError,
}: BuildNoticesInput): Notice[] => {
  const notices: Notice[] = [];

  if (refetchError) {
    notices.push({
      id: "refetch-error",
      tone: "danger",
      message: `${getApiErrorLabel(refetchError.code)}前回取得した内容を表示しています。`,
    });
  }
  if (data.source === "sample") {
    notices.push({ id: "sample", tone: "info", message: SAMPLE_DATA_LABEL });
  }
  if (data.github.state === "not_configured") {
    notices.push({
      id: "github-not-configured",
      tone: "info",
      message: GITHUB_NOT_CONFIGURED_LABEL,
    });
  }
  if (data.github.state === "error") {
    notices.push({
      id: "github-error",
      tone: "warning",
      message: GITHUB_ERROR_LABELS[data.github.reason],
    });
  }
  for (const warning of data.warnings) {
    notices.push({
      id: warning,
      tone: "warning",
      message: WARNING_LABELS[warning],
    });
  }
  return notices;
};
