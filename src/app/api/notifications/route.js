import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notification } from "@/db/schema";
import { handleRoute, jsonOk, requireUser } from "@/lib/http";

export async function GET() {
  return handleRoute(async () => {
    const current = await requireUser();
    const rows = await db
      .select()
      .from(notification)
      .where(eq(notification.userId, current.id))
      .orderBy(desc(notification.createdAt))
      .limit(50);
    return jsonOk({ data: rows });
  });
}
