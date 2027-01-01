import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { getOffer } from "@/services/offers";

export async function GET(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await getOffer(id, current.id) });
  });
}
