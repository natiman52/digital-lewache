import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { deleteItemImage } from "@/services/items";

export async function DELETE(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id, imageId } = await params;
    return jsonOk({ data: await deleteItemImage(current.id, id, imageId) });
  });
}
