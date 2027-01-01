import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { cancelListing } from "@/services/listings";

export async function POST(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await cancelListing(current.id, id) });
  });
}
