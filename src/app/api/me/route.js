import { handleRoute, jsonOk, requireUser } from "@/lib/http";
import { getUserProfile } from "@/services/users";

export async function GET() {
  return handleRoute(async () => {
    const current = await requireUser();
    return jsonOk({ data: await getUserProfile(current.id) });
  });
}
