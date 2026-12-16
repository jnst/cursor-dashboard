import { jsonResponse, toSanitizedErrorResponse } from "~/server/api-response";
import { loadDashboard } from "~/server/dashboard-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const isManualRefresh =
    new URL(request.url).searchParams.get("manualRefresh") === "true";
  try {
    return jsonResponse({
      body: await loadDashboard({ now: new Date(), isManualRefresh }),
    });
  } catch (error) {
    return toSanitizedErrorResponse(error);
  }
}
