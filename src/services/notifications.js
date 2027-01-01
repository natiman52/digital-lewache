import { db } from "@/db";
import { notification } from "@/db/schema";
import { createId } from "@/lib/ids";

export async function notify(tx, { userId, type, title, body, payload = null }) {
  const writer = tx ?? db;
  await writer.insert(notification).values({
    id: createId(),
    userId,
    type,
    title,
    body,
    payload,
  });
}

export async function notifyMany(tx, entries) {
  for (const entry of entries) {
    await notify(tx, entry);
  }
}
