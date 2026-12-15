import { jsonResponse, toSanitizedErrorResponse } from "~/server/api-response";
import { loadDashboard } from "~/server/dashboard-service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return jsonResponse({ body: await loadDashboard({ now: new Date() }) });
  } catch (error) {
    return toSanitizedErrorResponse(error);
  }
}
