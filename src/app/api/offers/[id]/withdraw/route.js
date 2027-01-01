import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { withdrawOffer } from "@/services/offers";

export async function POST(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await withdrawOffer(current.id, id) });
  });
}
