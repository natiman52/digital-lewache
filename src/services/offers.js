import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  item,
  listing,
  listingItem,
  offer,
  offerItem,
  trade,
  tradeItem,
} from "@/db/schema";
import { OFFER_TTL_DAYS } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { validateOfferMessage } from "@/lib/validation";
import { loadItemsByIds, loadUsersByIds } from "./catalog.js";
import { expireStaleOffers } from "./expiry.js";
import { resolveBundleItemIds } from "./listings.js";
import { notify, notifyMany } from "./notifications.js";
import { publicUser } from "./serialize.js";
import { requireUserLocation } from "./users.js";

function offerExpiryDate() {
  return new Date(Date.now() + OFFER_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export async function hydrateOffers(offerIds, client = db) {
  if (offerIds.length === 0) return [];

  const offers = await client.select().from(offer).where(inArray(offer.id, offerIds));
  const joins = await client
    .select()
    .from(offerItem)
    .where(inArray(offerItem.offerId, offerIds));
  const items = await loadItemsByIds(
    [...new Set(joins.map((row) => row.itemId))],
    client,
  );
  const itemMap = new Map(items.map((row) => [row.id, row]));
  const offerers = await loadUsersByIds(
    [...new Set(offers.map((row) => row.offererId))],
    client,
  );

  const itemsByOffer = new Map();
  for (const row of joins) {
    const list = itemsByOffer.get(row.offerId) ?? [];
    list.push(row);
    itemsByOffer.set(row.offerId, list);
  }

  const offerMap = new Map(offers.map((row) => [row.id, row]));
  return offerIds
    .map((id) => offerMap.get(id))
    .filter(Boolean)
    .map((row) => {
      const offerer = offerers.get(row.offererId);
      return {
        id: row.id,
        listingId: row.listingId,
        message: row.message,
        status: row.status,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        offerer: publicUser(offerer),
        location: publicUser(offerer)?.location ?? null,
        rating: publicUser(offerer)?.rating ?? { average: 0, count: 0 },
        items: (itemsByOffer.get(row.id) ?? [])
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((entry) => itemMap.get(entry.itemId))
          .filter(Boolean),
      };
    });
}

export async function getOffer(offerId, viewerId = null) {
  await expireStaleOffers();
  const [hydrated] = await hydrateOffers([offerId]);
  if (!hydrated) {
    throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
  }

  const [listingRow] = await db
    .select()
    .from(listing)
    .where(eq(listing.id, hydrated.listingId))
    .limit(1);

  const isOwner = viewerId && listingRow?.ownerId === viewerId;
  const isOfferer = viewerId && hydrated.offerer.id === viewerId;
  if (!isOwner && !isOfferer) {
    throw new AppError("FORBIDDEN", "You cannot view this offer", 403);
  }

  return hydrated;
}

export async function listListingOffers(listingId, viewerId) {
  await expireStaleOffers();

  const [listingRow] = await db
    .select()
    .from(listing)
    .where(eq(listing.id, listingId))
    .limit(1);
  if (!listingRow) {
    throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
  }

  const conditions = [eq(offer.listingId, listingId)];
  if (listingRow.ownerId !== viewerId) {
    conditions.push(eq(offer.offererId, viewerId));
  }

  const rows = await db
    .select({ id: offer.id })
    .from(offer)
    .where(and(...conditions))
    .orderBy(desc(offer.createdAt));

  return hydrateOffers(rows.map((row) => row.id));
}

export async function submitOffer(offererId, listingId, payload) {
  await expireStaleOffers();
  await requireUserLocation(offererId);
  const message = validateOfferMessage(payload?.message);

  const offerId = await db.transaction(async (tx) => {
    const [listingRow] = await tx
      .select()
      .from(listing)
      .where(eq(listing.id, listingId))
      .for("update");

    if (!listingRow) {
      throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
    }
    if (listingRow.ownerId === offererId) {
      throw new AppError("SELF_OFFER", "You cannot submit an offer on your own listing", 403);
    }
    if (listingRow.status !== "open") {
      throw new AppError(
        "LISTING_NOT_OPEN",
        "This listing is no longer accepting offers",
        409,
      );
    }

    const [existingPending] = await tx
      .select({ id: offer.id })
      .from(offer)
      .where(
        and(
          eq(offer.listingId, listingId),
          eq(offer.offererId, offererId),
          eq(offer.status, "pending"),
        ),
      )
      .limit(1);

    if (existingPending) {
      throw new AppError(
        "OFFER_ALREADY_PENDING",
        "You already have a pending offer on this listing",
        409,
        { offerId: existingPending.id },
      );
    }

    const itemIds = await resolveBundleItemIds(tx, offererId, payload ?? {});
    const id = createId();

    await tx.insert(offer).values({
      id,
      listingId,
      offererId,
      message,
      status: "pending",
      expiresAt: offerExpiryDate(),
    });

    await tx.insert(offerItem).values(
      itemIds.map((itemId, sortOrder) => ({
        offerId: id,
        itemId,
        sortOrder,
      })),
    );

    await notify(tx, {
      userId: listingRow.ownerId,
      type: "offer_received",
      title: "New exchange offer",
      body: "Someone submitted an offer on your listing.",
      payload: { offerId: id, listingId },
    });

    return id;
  });

  return getOffer(offerId, offererId);
}

async function lockItems(tx, itemIds) {
  const ordered = [...new Set(itemIds)].sort();
  if (ordered.length === 0) return [];
  return tx.select().from(item).where(inArray(item.id, ordered)).for("update");
}

async function declineOffers(tx, offersToDecline, reason) {
  if (offersToDecline.length === 0) return;

  const ids = offersToDecline.map((row) => row.id);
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

export async function acceptOffer(ownerId, offerId) {
  await expireStaleOffers();

  const tradeId = await db.transaction(async (tx) => {
    const [offerPreview] = await tx
      .select({ id: offer.id, listingId: offer.listingId })
      .from(offer)
      .where(eq(offer.id, offerId))
      .limit(1);

    if (!offerPreview) {
      throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
    }

    const [listingRow] = await tx
      .select()
      .from(listing)
      .where(eq(listing.id, offerPreview.listingId))
      .for("update");

    if (!listingRow) {
      throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
    }

    const [offerRow] = await tx
      .select()
      .from(offer)
      .where(eq(offer.id, offerId))
      .for("update");

    if (!offerRow) {
      throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
    }
    if (listingRow.ownerId !== ownerId) {
      throw new AppError("FORBIDDEN", "Only the listing owner can accept an offer", 403);
    }
    if (offerRow.status === "expired" || offerRow.expiresAt < new Date()) {
      if (offerRow.status === "pending") {
        await tx.update(offer).set({ status: "expired" }).where(eq(offer.id, offerId));
      }
      throw new AppError("OFFER_EXPIRED", "This offer has expired", 409);
    }
    if (offerRow.status !== "pending") {
      throw new AppError("OFFER_NOT_PENDING", "Only pending offers can be accepted", 409);
    }
    if (listingRow.status !== "open") {
      throw new AppError(
        "LISTING_NOT_OPEN",
        "This listing is already matched or closed",
        409,
      );
    }

    const listingItems = await tx
      .select()
      .from(listingItem)
      .where(eq(listingItem.listingId, listingRow.id));
    const offeredItems = await tx
      .select()
      .from(offerItem)
      .where(eq(offerItem.offerId, offerRow.id));

    const listingItemIds = listingItems.map((row) => row.itemId);
    const offerItemIds = offeredItems.map((row) => row.itemId);
    const reservedItemIds = [...listingItemIds, ...offerItemIds];

    const lockedItems = await lockItems(tx, reservedItemIds);
    if (lockedItems.length !== reservedItemIds.length) {
      throw new AppError("ITEM_NOT_FOUND", "One or more trade items were not found", 404);
    }

    for (const locked of lockedItems) {
      if (locked.status === "traded" || locked.status === "archived") {
        throw new AppError(
          "ITEM_UNAVAILABLE",
          `Item "${locked.name}" is ${locked.status} and cannot be accepted`,
          409,
          { itemId: locked.id, status: locked.status },
        );
      }
    }

    const id = createId();
    await tx.insert(trade).values({
      id,
      listingId: listingRow.id,
      offerId: offerRow.id,
      listerId: listingRow.ownerId,
      offererId: offerRow.offererId,
      status: "reserved",
    });

    await tx.insert(tradeItem).values([
      ...listingItemIds.map((itemId) => ({
        tradeId: id,
        itemId,
        side: "listing",
      })),
      ...offerItemIds.map((itemId) => ({
        tradeId: id,
        itemId,
        side: "offer",
      })),
    ]);

    await tx
      .update(item)
      .set({ reservedTradeId: id })
      .where(inArray(item.id, reservedItemIds));

    await tx
      .update(listing)
      .set({ status: "matched", acceptedOfferId: offerRow.id })
      .where(eq(listing.id, listingRow.id));

    await tx
      .update(offer)
      .set({ status: "accepted" })
      .where(eq(offer.id, offerRow.id));

    const otherPendingOnListing = await tx
      .select()
      .from(offer)
      .where(
        and(
          eq(offer.listingId, listingRow.id),
          eq(offer.status, "pending"),
        ),
      );

    await declineOffers(
      tx,
      otherPendingOnListing,
      "The listing owner accepted another offer.",
    );

    await notify(tx, {
      userId: offerRow.offererId,
      type: "offer_accepted",
      title: "Offer accepted",
      body: "Your exchange offer was accepted. The items are now reserved for handoff.",
      payload: { offerId: offerRow.id, listingId: listingRow.id, tradeId: id },
    });

    return id;
  });

  const [created] = await hydrateOffers([offerId]);
  return { offer: created, tradeId };
}

export async function declineOffer(ownerId, offerId) {
  await expireStaleOffers();

  await db.transaction(async (tx) => {
    const [offerPreview] = await tx
      .select({ listingId: offer.listingId })
      .from(offer)
      .where(eq(offer.id, offerId))
      .limit(1);
    if (!offerPreview) {
      throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
    }

    const [listingRow] = await tx
      .select()
      .from(listing)
      .where(eq(listing.id, offerPreview.listingId))
      .for("update");
    if (!listingRow) {
      throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
    }

    const [offerRow] = await tx
      .select()
      .from(offer)
      .where(eq(offer.id, offerId))
      .for("update");
    if (!offerRow) {
      throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
    }

    if (listingRow.ownerId !== ownerId) {
      throw new AppError("FORBIDDEN", "Only the listing owner can decline an offer", 403);
    }
    if (offerRow.status !== "pending") {
      throw new AppError("OFFER_NOT_PENDING", "Only pending offers can be declined", 409);
    }

    await tx.update(offer).set({ status: "declined" }).where(eq(offer.id, offerId));
    await notify(tx, {
      userId: offerRow.offererId,
      type: "offer_declined",
      title: "Offer declined",
      body: "The listing owner declined your exchange offer.",
      payload: { offerId, listingId: offerRow.listingId },
    });
  });

  return getOffer(offerId, ownerId);
}

export async function withdrawOffer(offererId, offerId) {
  await expireStaleOffers();

  await db.transaction(async (tx) => {
    const [offerRow] = await tx
      .select()
      .from(offer)
      .where(eq(offer.id, offerId))
      .for("update");
    if (!offerRow) {
      throw new AppError("OFFER_NOT_FOUND", "Offer not found", 404);
    }
    if (offerRow.offererId !== offererId) {
      throw new AppError("FORBIDDEN", "Only the offerer can withdraw this offer", 403);
    }
    if (offerRow.status !== "pending") {
      throw new AppError("OFFER_NOT_PENDING", "Only pending offers can be withdrawn", 409);
    }

    await tx.update(offer).set({ status: "withdrawn" }).where(eq(offer.id, offerId));

    const [listingRow] = await tx
      .select()
      .from(listing)
      .where(eq(listing.id, offerRow.listingId))
      .limit(1);

    if (listingRow) {
      await notify(tx, {
        userId: listingRow.ownerId,
        type: "offer_withdrawn",
        title: "Offer withdrawn",
        body: "An offer on your listing was withdrawn.",
        payload: { offerId, listingId: offerRow.listingId },
      });
    }
  });

  return getOffer(offerId, offererId);
}
