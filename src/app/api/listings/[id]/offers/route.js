import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { listListingOffers, submitOffer } from "@/services/offers";

export async function GET(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await listListingOffers(id, current.id) });
  });
}

export async function POST(request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    return jsonOk({ data: await submitOffer(current.id, id, body) }, 201);
  });
}
