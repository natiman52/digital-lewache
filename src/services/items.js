import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  item,
  itemCategory,
  itemImage,
  listing,
  listingItem,
  offer,
  offerItem,
} from "@/db/schema";
import { MAX_ITEM_IMAGES } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { validateImages, validateItemInput } from "@/lib/validation";
import { assertCategoriesExist, loadItemOrThrow, loadItemsByIds } from "./catalog.js";
import { itemIsInReservedTrade } from "./item-activity.js";

export async function createItemRecord(tx, ownerId, input) {
  const data = validateItemInput(input);
  await assertCategoriesExist(data.categoryIds, tx);

  const itemId = createId();
  await tx.insert(item).values({
    id: itemId,
    ownerId,
    name: data.name,
    details: data.details,
    condition: data.condition,
    usageDuration: data.usageDuration,
    status: "available",
  });

  await tx.insert(itemCategory).values(
    data.categoryIds.map((categoryId) => ({
      itemId,
      categoryId,
    })),
  );

  await tx.insert(itemImage).values(
    data.images.map((image) => ({
      id: createId(),
      itemId,
      url: image.url,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
    })),
  );

  return itemId;
}

export async function createItem(ownerId, input) {
  const itemId = await db.transaction(async (tx) => createItemRecord(tx, ownerId, input));
  return loadItemOrThrow(itemId);
}

export async function listOwnItems(ownerId) {
  const rows = await db
    .select({ id: item.id })
    .from(item)
    .where(eq(item.ownerId, ownerId));
  return loadItemsByIds(rows.map((row) => row.id));
}

export async function getItem(itemId) {
  return loadItemOrThrow(itemId);
}

async function getOwnedItemOrThrow(itemId, ownerId, client = db) {
  const [row] = await client
    .select()
    .from(item)
    .where(and(eq(item.id, itemId), eq(item.ownerId, ownerId)))
    .limit(1);
  if (!row) {
    throw new AppError("ITEM_NOT_FOUND", "Item not found", 404);
  }
  return row;
}

function assertItemMutable(row) {
  if (row.status === "traded") {
    throw new AppError(
      "ITEM_LOCKED",
      "This item has already been traded and cannot be changed",
      409,
    );
  }
  if (row.status === "archived") {
    throw new AppError("ITEM_ARCHIVED", "This item is archived", 409);
  }
}

async function assertItemNotInReservedTrade(itemId) {
  if (await itemIsInReservedTrade(itemId)) {
    throw new AppError(
      "ITEM_LOCKED",
      "This item is in an active trade and cannot be changed",
      409,
    );
  }
}

export async function updateItem(ownerId, itemId, input) {
  const row = await getOwnedItemOrThrow(itemId, ownerId);
  assertItemMutable(row);
  await assertItemNotInReservedTrade(itemId);
  const data = validateItemInput(input, { partial: true });

  await db.transaction(async (tx) => {
    const patch = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.details !== undefined) patch.details = data.details;
    if (data.condition !== undefined) patch.condition = data.condition;
    if (data.usageDuration !== undefined) patch.usageDuration = data.usageDuration;
    if (Object.keys(patch).length > 0) {
      await tx.update(item).set(patch).where(eq(item.id, itemId));
    }

    if (data.categoryIds) {
      await assertCategoriesExist(data.categoryIds, tx);
      await tx.delete(itemCategory).where(eq(itemCategory.itemId, itemId));
      await tx.insert(itemCategory).values(
        data.categoryIds.map((categoryId) => ({ itemId, categoryId })),
      );
    }

    if (data.images) {
      await tx.delete(itemImage).where(eq(itemImage.itemId, itemId));
      await tx.insert(itemImage).values(
        data.images.map((image) => ({
          id: createId(),
          itemId,
          url: image.url,
          sortOrder: image.sortOrder,
          isPrimary: image.isPrimary,
        })),
      );
    }
  });

  return loadItemOrThrow(itemId);
}

export async function addItemImage(ownerId, itemId, input) {
  const row = await getOwnedItemOrThrow(itemId, ownerId);
  assertItemMutable(row);
  await assertItemNotInReservedTrade(itemId);

  const images = await db
    .select()
    .from(itemImage)
    .where(eq(itemImage.itemId, itemId));

  if (images.length >= MAX_ITEM_IMAGES) {
    throw new AppError(
      "IMAGE_LIMIT",
      `An item can have at most ${MAX_ITEM_IMAGES} images`,
      400,
      { max: MAX_ITEM_IMAGES, current: images.length },
    );
  }

  const [normalized] = validateImages(
    [
      {
        url: typeof input === "string" ? input : input?.url,
        isPrimary: Boolean(input?.isPrimary) || images.length === 0,
      },
    ],
    { requireAtLeastOne: true, assignDefaultPrimary: images.length === 0 },
  );

  if (images.some((image) => image.url === normalized.url)) {
    throw new AppError("VALIDATION_ERROR", "That image is already attached to this item");
  }

  const nextOrder =
    images.reduce((max, image) => Math.max(max, image.sortOrder), -1) + 1;

  await db.transaction(async (tx) => {
    if (normalized.isPrimary) {
      await tx
        .update(itemImage)
        .set({ isPrimary: false })
        .where(eq(itemImage.itemId, itemId));
    }
    await tx.insert(itemImage).values({
      id: createId(),
      itemId,
      url: normalized.url,
      sortOrder: nextOrder,
      isPrimary: normalized.isPrimary,
    });
  });

  return loadItemOrThrow(itemId);
}

export async function reorderItemImages(ownerId, itemId, input) {
  const row = await getOwnedItemOrThrow(itemId, ownerId);
  assertItemMutable(row);
  await assertItemNotInReservedTrade(itemId);

  const imageIds = input?.imageIds;
  if (!Array.isArray(imageIds) || imageIds.length === 0) {
    throw new AppError("VALIDATION_ERROR", "imageIds must list every image on the item");
  }

  const images = await db
    .select()
    .from(itemImage)
    .where(eq(itemImage.itemId, itemId));

  if (images.length !== imageIds.length) {
    throw new AppError(
      "VALIDATION_ERROR",
      "imageIds must include each current image exactly once",
    );
  }

  const currentIds = new Set(images.map((image) => image.id));
  if (imageIds.some((id) => !currentIds.has(id)) || new Set(imageIds).size !== imageIds.length) {
    throw new AppError(
      "VALIDATION_ERROR",
      "imageIds must include each current image exactly once",
    );
  }

  const primaryImageId = input?.primaryImageId ?? imageIds[0];
  if (!currentIds.has(primaryImageId)) {
    throw new AppError("VALIDATION_ERROR", "primaryImageId must be one of the item images");
  }

  await db.transaction(async (tx) => {
    for (const [sortOrder, imageId] of imageIds.entries()) {
      await tx
        .update(itemImage)
        .set({
          sortOrder: sortOrder + 100,
          isPrimary: imageId === primaryImageId,
        })
        .where(eq(itemImage.id, imageId));
    }
    for (const [sortOrder, imageId] of imageIds.entries()) {
      await tx
        .update(itemImage)
        .set({ sortOrder })
        .where(eq(itemImage.id, imageId));
    }
  });

  return loadItemOrThrow(itemId);
}

export async function deleteItemImage(ownerId, itemId, imageId) {
  const row = await getOwnedItemOrThrow(itemId, ownerId);
  assertItemMutable(row);
  await assertItemNotInReservedTrade(itemId);

  const images = await db
    .select()
    .from(itemImage)
    .where(eq(itemImage.itemId, itemId));

  if (images.length <= 1) {
    throw new AppError("IMAGE_MIN", "Each item must keep at least 1 image", 400);
  }

  const target = images.find((image) => image.id === imageId);
  if (!target) {
    throw new AppError("IMAGE_NOT_FOUND", "Image not found", 404);
  }

  await db.transaction(async (tx) => {
    await tx.delete(itemImage).where(eq(itemImage.id, imageId));
    const remaining = images
      .filter((image) => image.id !== imageId)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const [sortOrder, image] of remaining.entries()) {
      await tx
        .update(itemImage)
        .set({
          sortOrder: sortOrder + 100,
        })
        .where(eq(itemImage.id, image.id));
    }
    for (const [sortOrder, image] of remaining.entries()) {
      await tx
        .update(itemImage)
        .set({
          sortOrder,
          isPrimary: target.isPrimary ? sortOrder === 0 : image.isPrimary,
        })
        .where(eq(itemImage.id, image.id));
    }
  });

  return loadItemOrThrow(itemId);
}

export async function archiveItem(ownerId, itemId) {
  const row = await getOwnedItemOrThrow(itemId, ownerId);
  assertItemMutable(row);
  await assertItemNotInReservedTrade(itemId);

  const activeListing = await db
    .select({ id: listing.id })
    .from(listingItem)
    .innerJoin(listing, eq(listing.id, listingItem.listingId))
    .where(
      and(
        eq(listingItem.itemId, itemId),
        inArray(listing.status, ["open", "matched"]),
      ),
    )
    .limit(1);

  if (activeListing.length > 0) {
    throw new AppError(
      "ITEM_IN_USE",
      "Remove this item from open or matched listings before archiving it",
      409,
    );
  }

  const pendingOffer = await db
    .select({ id: offer.id })
    .from(offerItem)
    .innerJoin(offer, eq(offer.id, offerItem.offerId))
    .where(and(eq(offerItem.itemId, itemId), eq(offer.status, "pending")))
    .limit(1);

  if (pendingOffer.length > 0) {
    throw new AppError(
      "ITEM_IN_USE",
      "Withdraw pending offers that include this item before archiving it",
      409,
    );
  }

  await db.update(item).set({ status: "archived" }).where(eq(item.id, itemId));
  return loadItemOrThrow(itemId);
}

export async function assertItemsAvailableForTrade(tx, itemIds, ownerId) {
  if (itemIds.length === 0) {
    throw new AppError("VALIDATION_ERROR", "At least one item is required");
  }

  const rows = await tx
    .select()
    .from(item)
    .where(inArray(item.id, itemIds))
    .for("update");

  if (rows.length !== itemIds.length) {
    throw new AppError("ITEM_NOT_FOUND", "One or more items were not found", 404);
  }

  for (const row of rows) {
    if (row.ownerId !== ownerId) {
      throw new AppError("ITEM_FORBIDDEN", "You can only use items that you own", 403);
    }
    if (row.status === "traded" || row.status === "archived") {
      throw new AppError(
        "ITEM_UNAVAILABLE",
        `Item "${row.name}" is ${row.status} and cannot be used in a new listing or offer`,
        409,
        { itemId: row.id, status: row.status },
      );
    }
  }

  const images = await tx
    .select()
    .from(itemImage)
    .where(inArray(itemImage.itemId, itemIds));
  const categories = await tx
    .select()
    .from(itemCategory)
    .where(inArray(itemCategory.itemId, itemIds));

  for (const itemId of itemIds) {
    const imageCount = images.filter((image) => image.itemId === itemId).length;
    const categoryCount = categories.filter((join) => join.itemId === itemId).length;
    if (imageCount < 1 || imageCount > MAX_ITEM_IMAGES) {
      throw new AppError(
        "IMAGE_LIMIT",
        "Each item must have between 1 and 8 images",
        400,
        { itemId, imageCount },
      );
    }
    if (categoryCount < 1) {
      throw new AppError("VALIDATION_ERROR", "Each item needs at least one category", 400, {
        itemId,
      });
    }
  }

  return rows;
}
