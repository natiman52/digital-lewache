import { eq } from "drizzle-orm";
import { db } from "./index.js";
import { category } from "./schema.js";
import { DEFAULT_CATEGORIES } from "../lib/constants.js";
import { createId } from "../lib/ids.js";

export async function seedCategories() {
  const existing = await db.select({ id: category.id }).from(category).limit(1);
  if (existing.length > 0) return;

  const idsBySlug = new Map();

  for (const entry of DEFAULT_CATEGORIES) {
    const id = createId();
    idsBySlug.set(entry.slug, id);
    await db.insert(category).values({
      id,
      name: entry.name,
      slug: entry.slug,
      parentId: entry.parentSlug ? idsBySlug.get(entry.parentSlug) : null,
    });
  }
}

export async function getCategoryBySlug(slug) {
  const [row] = await db
    .select()
    .from(category)
    .where(eq(category.slug, slug))
    .limit(1);
  return row ?? null;
}
