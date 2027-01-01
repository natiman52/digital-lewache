import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { addItemImage, reorderItemImages } from "@/services/items";

export async function POST(request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    return jsonOk({ data: await addItemImage(current.id, id, body) }, 201);
  });
}

export async function PATCH(request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    return jsonOk({ data: await reorderItemImages(current.id, id, body) });
  });
}
