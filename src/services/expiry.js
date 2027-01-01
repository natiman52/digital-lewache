import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { offer } from "@/db/schema";
import { notify } from "./notifications.js";

export async function expireStaleOffers(client = db) {
  const now = new Date();
  const stale = await client
    .select()
    .from(offer)
    .where(and(eq(offer.status, "pending"), lt(offer.expiresAt, now)));

  if (stale.length === 0) return 0;

  for (const row of stale) {
    await client
      .update(offer)
      .set({ status: "expired" })
      .where(and(eq(offer.id, row.id), eq(offer.status, "pending")));

    await notify(client, {
      userId: row.offererId,
      type: "offer_expired",
      title: "Offer expired",
      body: "Your exchange offer expired before the listing owner responded.",
      payload: { offerId: row.id, listingId: row.listingId },
    });
  }

  return stale.length;
}
