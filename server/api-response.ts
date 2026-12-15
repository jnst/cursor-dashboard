import "server-only";
import type { ApiErrorBody, ApiErrorCode } from "~/lib/dashboard-types";
import { CursorApiError, type CursorApiErrorKind } from "./cursor-api";

const PRIVATE_NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const ERROR_BY_CURSOR_KIND: Record<
  CursorApiErrorKind,
  { error: ApiErrorCode; httpStatus: number }
> = {
  unauthorized: { error: "cursor_unauthorized", httpStatus: 502 },
  rate_limited: { error: "cursor_rate_limited", httpStatus: 503 },
  not_found: { error: "not_found", httpStatus: 404 },
  unavailable: { error: "cursor_unavailable", httpStatus: 502 },
};

interface JsonResponseInput {
  body: unknown;
  httpStatus?: number;
}

interface ErrorResponseInput {
  error: ApiErrorCode;
  httpStatus: number;
}

export const jsonResponse = ({
  body,
  httpStatus = 200,
}: JsonResponseInput): Response =>
  Response.json(body, {
    status: httpStatus,
    headers: PRIVATE_NO_STORE_HEADERS,
  });

export const errorResponse = ({
  error,
  httpStatus,
}: ErrorResponseInput): Response =>
  jsonResponse({ body: { error } satisfies ApiErrorBody, httpStatus });

export const toSanitizedErrorResponse = (error: unknown): Response => {
  if (!(error instanceof CursorApiError)) throw error;
  return errorResponse(ERROR_BY_CURSOR_KIND[error.kind]);
};
