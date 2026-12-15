import {
  errorResponse,
  jsonResponse,
  toSanitizedErrorResponse,
} from "~/server/api-response";
import { loadRunDetail } from "~/server/dashboard-service";

export const dynamic = "force-dynamic";

const PATH_SAFE_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ agentId: string; runId: string }> },
): Promise<Response> {
  const { agentId, runId } = await params;
  if (!PATH_SAFE_ID_REGEX.test(agentId) || !PATH_SAFE_ID_REGEX.test(runId)) {
    return errorResponse({ error: "invalid_request", httpStatus: 400 });
  }

  try {
    const detail = await loadRunDetail({ agentId, runId, now: new Date() });
    return detail
      ? jsonResponse({ body: detail })
      : errorResponse({ error: "not_found", httpStatus: 404 });
  } catch (error) {
    return toSanitizedErrorResponse(error);
  }
}
