import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { createItem, listOwnItems } from "@/services/items";

export async function GET() {
  return handleRoute(async () => {
    const current = await requireUser();
    return jsonOk({ data: await listOwnItems(current.id) });
  });
}

export async function POST(request) {
  return handleRoute(async () => {
    const current = await requireUser();
    const body = await readJson(request);
    return jsonOk({ data: await createItem(current.id, body) }, 201);
  });
}
