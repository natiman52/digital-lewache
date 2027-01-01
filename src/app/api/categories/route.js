import { db } from "@/db";
import { category } from "@/db/schema";
import { handleRoute, jsonOk } from "@/lib/http";
import { publicCategory } from "@/services/serialize";

export async function GET() {
  return handleRoute(async () => {
    const rows = await db.select().from(category);
    return jsonOk({ data: rows.map(publicCategory) });
  });
}
