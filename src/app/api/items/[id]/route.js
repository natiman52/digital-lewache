import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { archiveItem, getItem, updateItem } from "@/services/items";

export async function GET(_request, { params }) {
  return handleRoute(async () => {
    const { id } = await params;
    return jsonOk({ data: await getItem(id) });
  });
}

export async function PATCH(request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    const body = await readJson(request);
    return jsonOk({ data: await updateItem(current.id, id, body) });
  });
}

export async function DELETE(_request, { params }) {
  return handleRoute(async () => {
    const current = await requireUser();
    const { id } = await params;
    return jsonOk({ data: await archiveItem(current.id, id) });
  });
}
