import {
  handleRoute,
  jsonOk,
  parsePagination,
  readJson,
  requireUser,
} from "@/lib/http";
import { createListing, listListings } from "@/services/listings";

export async function GET(request) {
  return handleRoute(async () => {
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams);
    const result = await listListings({
      ...pagination,
      q: searchParams.get("q") ?? undefined,
      categoryId: searchParams.get("categoryId") ?? undefined,
      condition: searchParams.get("condition") ?? undefined,
      usageDuration: searchParams.get("usageDuration") ?? undefined,
      city: searchParams.get("city") ?? undefined,
      neighborhood: searchParams.get("neighborhood") ?? undefined,
      wantMode: searchParams.get("wantMode") ?? undefined,
      minRating: searchParams.get("minRating") ?? undefined,
      status: searchParams.get("status") ?? "open",
      ownerId: searchParams.get("ownerId") ?? undefined,
    });
    return jsonOk(result);
  });
}

export async function POST(request) {
  return handleRoute(async () => {
    const current = await requireUser();
    const body = await readJson(request);
    return jsonOk({ data: await createListing(current.id, body) }, 201);
  });
}
