import { handleRoute, jsonOk } from "@/lib/http";
import { getListing } from "@/services/listings";

export async function GET(_request, { params }) {
  return handleRoute(async () => {
    const { id } = await params;
    return jsonOk({ data: await getListing(id) });
  });
}
