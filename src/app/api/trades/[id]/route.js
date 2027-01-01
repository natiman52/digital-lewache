import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { getTrade } from "@/services/trades";

export async function GET(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await getTrade(id, current.id) });
  });
}
