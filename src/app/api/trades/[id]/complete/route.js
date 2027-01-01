import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { confirmTradeHandoff } from "@/services/trades";

export async function POST(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await confirmTradeHandoff(current.id, id) });
  });
}
