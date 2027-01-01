import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { submitReview } from "@/services/trades";

export async function POST(request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    return jsonOk({ data: await submitReview(current.id, id, body) }, 201);
  });
}
