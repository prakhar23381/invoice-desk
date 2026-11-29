/** Shared helpers for API route handlers: JSON errors with a useful message. */
import { ZodError } from "zod";
import { HttpError } from "./runs";

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof ZodError)
    return Response.json(
      { error: "Invalid input", issues: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) },
      { status: 400 },
    );
  console.error(err);
  return Response.json({ error: err instanceof Error ? err.message : "Something went wrong" }, { status: 500 });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    return errorResponse(err);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assertUuid(id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Run not found.");
}
