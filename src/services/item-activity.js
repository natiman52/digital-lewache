import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  listing,
  listingItem,
  offer,
  offerItem,
  trade,
  tradeItem,
} from "@/db/schema";
import { VARIABLE_TAG } from "@/lib/constants";

const ACTIVE_LISTING_STATUSES = ["open", "matched"];
const ACTIVE_OFFER_STATUSES = ["pending", "accepted"];

export async function loadItemActivity(itemIds, client = db) {
  const activity = new Map(
    itemIds.map((itemId) => [
      itemId,
      {
        listingCount: 0,
        offerCount: 0,
        reservedTradeCount: 0,
        isVariable: false,
        tags: [],
      },
    ]),
  );

  if (itemIds.length === 0) return activity;

  const listingRows = await client
    .select({
      itemId: listingItem.itemId,
      listingId: listing.id,
    })
    .from(listingItem)
    .innerJoin(listing, eq(listing.id, listingItem.listingId))
    .where(
      and(
        inArray(listingItem.itemId, itemIds),
        inArray(listing.status, ACTIVE_LISTING_STATUSES),
      ),
    );

  const offerRows = await client
    .select({
      itemId: offerItem.itemId,
      offerId: offer.id,
    })
    .from(offerItem)
    .innerJoin(offer, eq(offer.id, offerItem.offerId))
    .where(
      and(
        inArray(offerItem.itemId, itemIds),
        inArray(offer.status, ACTIVE_OFFER_STATUSES),
      ),
    );

  const tradeRows = await client
    .select({
      itemId: tradeItem.itemId,
      tradeId: trade.id,
    })
    .from(tradeItem)
    .innerJoin(trade, eq(trade.id, tradeItem.tradeId))
    .where(
      and(inArray(tradeItem.itemId, itemIds), eq(trade.status, "reserved")),
    );

  for (const row of listingRows) {
    activity.get(row.itemId).listingCount += 1;
  }
  for (const row of offerRows) {
    activity.get(row.itemId).offerCount += 1;
  }
  for (const row of tradeRows) {
    activity.get(row.itemId).reservedTradeCount += 1;
  }

  for (const entry of activity.values()) {
    const activeAttachments = entry.listingCount + entry.offerCount;
    entry.isVariable = activeAttachments > 1 || entry.reservedTradeCount > 0;
    entry.tags = entry.isVariable ? [VARIABLE_TAG] : [];
  }

  return activity;
}

export async function itemIsInReservedTrade(itemId, client = db) {
  const [row] = await client
    .select({ id: trade.id })
    .from(tradeItem)
    .innerJoin(trade, eq(trade.id, tradeItem.tradeId))
    .where(and(eq(tradeItem.itemId, itemId), eq(trade.status, "reserved")))
    .limit(1);
  return Boolean(row);
}
