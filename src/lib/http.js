import { getSession } from "@/lib/session";
import { AppError, isAppError } from "@/lib/errors";

export function jsonOk(data, status = 200) {
  return Response.json(data, { status });
}

export function jsonError(error) {
  if (isAppError(error)) {
    return Response.json(
      {
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null,
        },
      },
      { status: error.status },
    );
  }

  console.error(error);
  return Response.json(
    {
      error: {
        code: "INTERNAL",
        message: "Unexpected server error",
        details: null,
      },
    },
    { status: 500 },
  );
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new AppError("INVALID_JSON", "Request body must be valid JSON", 400);
  }
}

export async function requireUser() {
  const session = await getSession();
  if (!session?.user?.id) {
    throw new AppError("UNAUTHENTICATED", "Sign in required", 401);
  }
  return session.user;
}

export async function optionalUser() {
  const session = await getSession();
  return session?.user ?? null;
}

export async function handleRoute(handler) {
  try {
    return await handler();
  } catch (error) {
    return jsonError(error);
  }
}

export function parsePagination(searchParams) {
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const requestedSize =
    Number.parseInt(searchParams.get("limit") ?? "20", 10) || 20;
  const limit = Math.min(50, Math.max(1, requestedSize));
  return { page, limit, offset: (page - 1) * limit };
}
