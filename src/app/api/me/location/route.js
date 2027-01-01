import { handleRoute, jsonOk, readJson, requireUser } from "@/lib/http";
import { clearUserLocation, updateUserLocation } from "@/services/users";

export async function PATCH(request) {
  return handleRoute(async () => {
    const current = await requireUser();
    const body = await readJson(request);
    return jsonOk({ data: await updateUserLocation(current.id, body) });
  });
}

export async function DELETE() {
  return handleRoute(async () => {
    const current = await requireUser();
    return jsonOk({ data: await clearUserLocation(current.id) });
  });
}
