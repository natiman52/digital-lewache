import { and, eq, inArray, ne } from "drizzle-orm";
import {
  item,
  listing,
  listingItem,
  offer,
  offerItem,
  trade,
  tradeItem,
} from "@/db/schema";
import { notify, notifyMany } from "./notifications.js";

async function declineOffers(tx, offersToDecline, reason) {
  if (offersToDecline.length === 0) return;

  const ids = [...new Set(offersToDecline.map((row) => row.id))];
  await tx
    .update(offer)
    .set({ status: "declined" })
    .where(and(inArray(offer.id, ids), eq(offer.status, "pending")));

  await notifyMany(
    tx,
    offersToDecline.map((row) => ({
      userId: row.offererId,
      type: "offer_declined",
      title: "Offer declined",
      body: reason,
      payload: { offerId: row.id, listingId: row.listingId },
    })),
  );
}

export async function cascadeCompletedItems(tx, { tradeId, listingId, itemIds }) {
  if (itemIds.length === 0) return;

  await tx
    .update(item)
    .set({ status: "traded", reservedTradeId: tradeId })
    .where(inArray(item.id, itemIds));

  const otherReservedTrades = await tx
    .select({
      tradeId: trade.id,
      listingId: trade.listingId,
      offerId: trade.offerId,
      listerId: trade.listerId,
      offererId: trade.offererId,
    })
    .from(tradeItem)
    .innerJoin(trade, eq(trade.id, tradeItem.tradeId))
    .where(
      and(
        inArray(tradeItem.itemId, itemIds),
        eq(trade.status, "reserved"),
        ne(trade.id, tradeId),
      ),
    );

  const uniqueTrades = [
    ...new Map(otherReservedTrades.map((row) => [row.tradeId, row])).values(),
  ];

  for (const other of uniqueTrades) {
    await tx
      .update(trade)
      .set({ status: "cancelled" })
      .where(and(eq(trade.id, other.tradeId), eq(trade.status, "reserved")));
    await tx
      .update(listing)
      .set({ status: "unavailable" })
      .where(eq(listing.id, other.listingId));
    await tx
      .update(offer)
      .set({ status: "declined" })
      .where(eq(offer.id, other.offerId));

    await notify(tx, {
      userId: other.listerId,
      type: "trade_cancelled",
      title: "Trade cancelled",
      body: "This trade was cancelled because an item was completed in another exchange.",
      payload: { tradeId: other.tradeId, listingId: other.listingId },
    });
    await notify(tx, {
      userId: other.offererId,
      type: "trade_cancelled",
      title: "Trade cancelled",
      body: "This trade was cancelled because an item was completed in another exchange.",
      payload: { tradeId: other.tradeId, listingId: other.listingId },
    });
  }

  const affectedListings = await tx
    .select({
      listingId: listing.id,
      ownerId: listing.ownerId,
      status: listing.status,
    })
    .from(listingItem)
    .innerJoin(listing, eq(listing.id, listingItem.listingId))
    .where(
      and(
        inArray(listingItem.itemId, itemIds),
        inArray(listing.status, ["open", "matched"]),
        ne(listing.id, listingId),
      ),
    );

  const listingsToInvalidate = [
    ...new Map(affectedListings.map((row) => [row.listingId, row])).values(),
  ];

  for (const row of listingsToInvalidate) {
    await tx
      .update(listing)
      .set({ status: "unavailable" })
      .where(eq(listing.id, row.listingId));

    const pending = await tx
      .select()
      .from(offer)
      .where(and(eq(offer.listingId, row.listingId), eq(offer.status, "pending")));

    await declineOffers(
      tx,
      pending,
      "This listing is unavailable because one of its items was traded.",
    );

    await notify(tx, {
      userId: row.ownerId,
      type: "listing_unavailable",
      title: "Listing unavailable",
      body: "Your listing is unavailable because an item in it was traded elsewhere.",
      payload: { listingId: row.listingId },
    });
  }

  const pendingOffers = await tx
    .select({
      id: offer.id,
      listingId: offer.listingId,
      offererId: offer.offererId,
    })
    .from(offerItem)
    .innerJoin(offer, eq(offer.id, offerItem.offerId))
    .where(and(inArray(offerItem.itemId, itemIds), eq(offer.status, "pending")));

  await declineOffers(
    tx,
    pendingOffers,
    "Your offer was declined because one of its items was traded.",
  );
}
