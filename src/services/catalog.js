import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  category,
  item,
  itemCategory,
  itemImage,
  user,
} from "@/db/schema";
import { AppError } from "@/lib/errors";
import { loadItemActivity } from "./item-activity.js";
import { publicCategory, publicItem, publicLocation, publicUser } from "./serialize.js";

export async function loadUsersByIds(userIds, client = db) {
  if (userIds.length === 0) return new Map();
  const rows = await client.select().from(user).where(inArray(user.id, userIds));
  return new Map(rows.map((row) => [row.id, row]));
}

export async function loadCategoriesByIds(categoryIds, client = db) {
  if (categoryIds.length === 0) return [];
  return client.select().from(category).where(inArray(category.id, categoryIds));
}

export async function assertCategoriesExist(categoryIds, client = db) {
  const rows = await loadCategoriesByIds(categoryIds, client);
  if (rows.length !== categoryIds.length) {
    throw new AppError("UNKNOWN_CATEGORY", "One or more categories do not exist", 400);
  }
  return rows;
}

export async function loadItemsByIds(itemIds, client = db) {
  if (itemIds.length === 0) return [];

  const items = await client.select().from(item).where(inArray(item.id, itemIds));
  const images = await client
    .select()
    .from(itemImage)
    .where(inArray(itemImage.itemId, itemIds));
  const joins = await client
    .select()
    .from(itemCategory)
    .where(inArray(itemCategory.itemId, itemIds));
  const categoryIds = [...new Set(joins.map((join) => join.categoryId))];
  const categories = await loadCategoriesByIds(categoryIds, client);
  const categoryMap = new Map(categories.map((row) => [row.id, row]));
  const ownerIds = [...new Set(items.map((row) => row.ownerId))];
  const owners = await loadUsersByIds(ownerIds, client);

  const imagesByItem = groupBy(images, (row) => row.itemId);
  const categoriesByItem = groupBy(joins, (row) => row.itemId);
  const activity = await loadItemActivity(itemIds, client);

  return items.map((row) => {
    const owner = owners.get(row.ownerId);
    const itemActivity = activity.get(row.id);
    return publicItem(row, {
      images: imagesByItem.get(row.id) ?? [],
      categories: (categoriesByItem.get(row.id) ?? [])
        .map((join) => categoryMap.get(join.categoryId))
        .filter(Boolean)
        .map(publicCategory),
      owner: publicUser(owner),
      location: publicLocation(owner),
      isVariable: itemActivity?.isVariable ?? false,
      tags: itemActivity?.tags ?? [],
    });
  });
}

export async function loadItemOrThrow(itemId, client = db) {
  const [loaded] = await loadItemsByIds([itemId], client);
  if (!loaded) {
    throw new AppError("ITEM_NOT_FOUND", "Item not found", 404);
  }
  return loaded;
}

export async function getOwnedItems(itemIds, ownerId, client = db) {
  if (itemIds.length === 0) return [];
  return client
    .select()
    .from(item)
    .where(and(inArray(item.id, itemIds), eq(item.ownerId, ownerId)));
}

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }
  return map;
}
