import {
  and,
  desc,
  eq,
  gte,
  inArray,
  like,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  category,
  item,
  itemCategory,
  listing,
  listingDesiredCategory,
  listingItem,
  offer,
  user,
} from "@/db/schema";
import { LISTING_STATUSES } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import {
  assertBundleSize,
  requireString,
  validateBundleIds,
  validateItemInput,
  validateWant,
} from "@/lib/validation";
import {
  assertCategoriesExist,
  loadItemsByIds,
  loadUsersByIds,
} from "./catalog.js";
import { expireStaleOffers } from "./expiry.js";
import { assertItemsAvailableForTrade, createItemRecord } from "./items.js";
import { notify } from "./notifications.js";
import { publicCategory, publicUser } from "./serialize.js";
import { requireUserLocation } from "./users.js";

async function resolveBundleItemIds(tx, ownerId, payload) {
  const existingItemIds = payload.existingItemIds
    ? validateBundleIds(payload.existingItemIds, "existingItemIds")
    : [];
  const newItems = Array.isArray(payload.items) ? payload.items : [];

  if (payload.items !== undefined && !Array.isArray(payload.items)) {
    throw new AppError("VALIDATION_ERROR", "items must be an array");
  }

  for (const newItem of newItems) {
    validateItemInput(newItem);
  }

  assertBundleSize(existingItemIds.length + newItems.length);

  const createdIds = [];
  for (const newItem of newItems) {
    createdIds.push(await createItemRecord(tx, ownerId, newItem));
  }

  const itemIds = [...existingItemIds, ...createdIds];
  if (new Set(itemIds).size !== itemIds.length) {
    throw new AppError("VALIDATION_ERROR", "The same item cannot appear twice in a bundle");
  }

  await assertItemsAvailableForTrade(tx, itemIds, ownerId);
  return itemIds;
}

export async function hydrateListings(listingIds, client = db) {
  if (listingIds.length === 0) return [];

  const listings = await client
    .select()
    .from(listing)
    .where(inArray(listing.id, listingIds));
  const listingItems = await client
    .select()
    .from(listingItem)
    .where(inArray(listingItem.listingId, listingIds));
  const desired = await client
    .select()
    .from(listingDesiredCategory)
    .where(inArray(listingDesiredCategory.listingId, listingIds));

  const itemIds = [...new Set(listingItems.map((row) => row.itemId))];
  const items = await loadItemsByIds(itemIds, client);
  const itemMap = new Map(items.map((row) => [row.id, row]));

  const categoryIds = [...new Set(desired.map((row) => row.categoryId))];
  const categories =
    categoryIds.length === 0
      ? []
      : await client
          .select()
          .from(category)
          .where(inArray(category.id, categoryIds));
  const categoryMap = new Map(categories.map((row) => [row.id, publicCategory(row)]));

  const owners = await loadUsersByIds(
    [...new Set(listings.map((row) => row.ownerId))],
    client,
  );

  const itemsByListing = new Map();
  for (const row of listingItems) {
    const list = itemsByListing.get(row.listingId) ?? [];
    list.push(row);
    itemsByListing.set(row.listingId, list);
  }

  const desiredByListing = new Map();
  for (const row of desired) {
    const list = desiredByListing.get(row.listingId) ?? [];
    list.push(row);
    desiredByListing.set(row.listingId, list);
  }

  const listingMap = new Map(listings.map((row) => [row.id, row]));

  return listingIds
    .map((id) => listingMap.get(id))
    .filter(Boolean)
    .map((row) => {
      const owner = owners.get(row.ownerId);
      const bundled = (itemsByListing.get(row.id) ?? [])
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((entry) => itemMap.get(entry.itemId))
        .filter(Boolean);

      return {
        id: row.id,
        title: row.title,
        description: row.description,
        status: row.status,
        want: {
          mode: row.wantMode,
          desiredItemName: row.desiredItemName,
          desiredDetails: row.desiredDetails,
          categories: (desiredByListing.get(row.id) ?? [])
            .map((entry) => categoryMap.get(entry.categoryId))
            .filter(Boolean),
        },
        items: bundled,
        owner: publicUser(owner),
        location: publicUser(owner)?.location ?? null,
        rating: publicUser(owner)?.rating ?? { average: 0, count: 0 },
        acceptedOfferId: row.acceptedOfferId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
}

export async function getListing(listingId) {
  await expireStaleOffers();
  const [hydrated] = await hydrateListings([listingId]);
  if (!hydrated) {
    throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
  }
  return hydrated;
}

export async function createListing(ownerId, payload) {
  await requireUserLocation(ownerId);

  const title = requireString(payload?.title, "title", { min: 3, max: 160 });
  const description = requireString(payload?.description, "description", {
    min: 8,
    max: 5000,
  });
  const want = validateWant(payload?.want);

  const listingId = await db.transaction(async (tx) => {
    if (want.categoryIds.length > 0) {
      await assertCategoriesExist(want.categoryIds, tx);
    }

    const itemIds = await resolveBundleItemIds(tx, ownerId, payload ?? {});

    const id = createId();
    await tx.insert(listing).values({
      id,
      ownerId,
      title,
      description,
      status: "open",
      wantMode: want.mode,
      desiredItemName: want.desiredItemName,
      desiredDetails: want.desiredDetails,
    });

    await tx.insert(listingItem).values(
      itemIds.map((itemId, sortOrder) => ({
        listingId: id,
        itemId,
        sortOrder,
      })),
    );

    if (want.categoryIds.length > 0) {
      await tx.insert(listingDesiredCategory).values(
        want.categoryIds.map((categoryId) => ({
          listingId: id,
          categoryId,
        })),
      );
    }

    return id;
  });

  return getListing(listingId);
}

export async function listListings(filters = {}) {
  await expireStaleOffers();

  const conditions = [];
  const status = filters.status ?? "open";
  if (status !== "all") {
    if (!LISTING_STATUSES.includes(status)) {
      throw new AppError("VALIDATION_ERROR", "Unknown listing status");
    }
    conditions.push(eq(listing.status, status));
  }

  if (filters.wantMode) {
    conditions.push(eq(listing.wantMode, filters.wantMode));
  }
  if (filters.ownerId) {
    conditions.push(eq(listing.ownerId, filters.ownerId));
  }
  if (filters.city) {
    conditions.push(eq(user.city, filters.city));
  }
  if (filters.neighborhood) {
    conditions.push(eq(user.neighborhood, filters.neighborhood));
  }
  if (filters.minRating != null && filters.minRating !== "") {
    const minRating = Number(filters.minRating);
    if (!Number.isFinite(minRating) || minRating < 0 || minRating > 5) {
      throw new AppError("VALIDATION_ERROR", "minRating must be between 0 and 5");
    }
    conditions.push(gte(user.ratingAverage, String(minRating)));
  }
  if (filters.q) {
    const term = `%${filters.q.trim()}%`;
    conditions.push(
      or(like(listing.title, term), like(listing.description, term), like(item.name, term)),
    );
  }
  if (filters.categoryId) {
    conditions.push(eq(itemCategory.categoryId, filters.categoryId));
  }
  if (filters.condition) {
    conditions.push(eq(item.condition, filters.condition));
  }
  if (filters.usageDuration) {
    conditions.push(eq(item.usageDuration, filters.usageDuration));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const limit = filters.limit ?? 20;
  const offset = filters.offset ?? 0;

  const idRows = await db
    .selectDistinct({ id: listing.id, createdAt: listing.createdAt })
    .from(listing)
    .innerJoin(user, eq(user.id, listing.ownerId))
    .innerJoin(listingItem, eq(listingItem.listingId, listing.id))
    .innerJoin(item, eq(item.id, listingItem.itemId))
    .leftJoin(itemCategory, eq(itemCategory.itemId, item.id))
    .where(whereClause)
    .orderBy(desc(listing.createdAt))
    .limit(limit)
    .offset(offset);

  const countRows = await db
    .select({ total: sql`count(distinct ${listing.id})` })
    .from(listing)
    .innerJoin(user, eq(user.id, listing.ownerId))
    .innerJoin(listingItem, eq(listingItem.listingId, listing.id))
    .innerJoin(item, eq(item.id, listingItem.itemId))
    .leftJoin(itemCategory, eq(itemCategory.itemId, item.id))
    .where(whereClause);

  const listings = await hydrateListings(idRows.map((row) => row.id));
  return {
    data: listings,
    pagination: {
      page: filters.page ?? 1,
      limit,
      total: Number(countRows[0]?.total ?? 0),
    },
  };
}

export async function cancelListing(ownerId, listingId) {
  await expireStaleOffers();

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(listing)
      .where(eq(listing.id, listingId))
      .for("update");

    if (!row) {
      throw new AppError("LISTING_NOT_FOUND", "Listing not found", 404);
    }
    if (row.ownerId !== ownerId) {
      throw new AppError("FORBIDDEN", "Only the listing owner can cancel this listing", 403);
    }
    if (row.status !== "open") {
      throw new AppError(
        "LISTING_NOT_OPEN",
        "Only open listings can be cancelled",
        409,
      );
    }

    await tx
      .update(listing)
      .set({ status: "cancelled" })
      .where(eq(listing.id, listingId));

    const pending = await tx
      .select()
      .from(offer)
      .where(and(eq(offer.listingId, listingId), eq(offer.status, "pending")));

    if (pending.length > 0) {
      await tx
        .update(offer)
        .set({ status: "declined" })
        .where(and(eq(offer.listingId, listingId), eq(offer.status, "pending")));

      for (const pendingOffer of pending) {
        await notify(tx, {
          userId: pendingOffer.offererId,
          type: "offer_declined",
          title: "Listing cancelled",
          body: "The listing you offered on was cancelled, so your offer was declined.",
          payload: { offerId: pendingOffer.id, listingId },
        });
      }
    }
  });

  return getListing(listingId);
}

export { resolveBundleItemIds };
