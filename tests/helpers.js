import { eq } from "drizzle-orm";
import { db } from "@/db";
import { category, user } from "@/db/schema";
import { createId } from "@/lib/ids";
import { createItem } from "@/services/items";
import { createListing } from "@/services/listings";
import { submitOffer } from "@/services/offers";
import { updateUserLocation } from "@/services/users";

export const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

export async function getCategoryMap() {
  const rows = await db.select().from(category);
  return Object.fromEntries(rows.map((row) => [row.slug, row.id]));
}

export async function createTestUser({
  name = "Tester",
  city = "Addis Ababa",
  neighborhood = "Bole",
} = {}) {
  const id = createId();
  await db.insert(user).values({
    id,
    name,
    email: `${name.toLowerCase()}-${id}@example.com`,
    emailVerified: true,
    city,
    neighborhood,
    ratingAverage: "0.00",
    ratingCount: 0,
  });
  return id;
}

export function itemInput(name, categoryIds, extras = {}) {
  return {
    name,
    details: `${name} is in working condition with light wear.`,
    condition: extras.condition ?? "used_good",
    usageDuration: extras.usageDuration ?? "1_year",
    categoryIds,
    images:
      extras.images ??
      [
        { url: `https://example.com/${encodeURIComponent(name)}-1.jpg`, isPrimary: true },
        { url: `https://example.com/${encodeURIComponent(name)}-2.jpg` },
      ],
  };
}

export async function createOwnedItem(ownerId, name, categoryIds, extras = {}) {
  return createItem(ownerId, itemInput(name, categoryIds, extras));
}

export async function createOpenListing(ownerId, itemIds, title = "Exchange listing") {
  return createListing(ownerId, {
    title,
    description: "A bundled exchange listing used by automated tests.",
    want: { mode: "open_to_offers" },
    existingItemIds: itemIds,
  });
}

export async function offerExistingItems(offererId, listingId, itemIds, message) {
  return submitOffer(offererId, listingId, {
    message,
    existingItemIds: itemIds,
  });
}

export async function setLocation(userId, city, neighborhood = "Bole") {
  return updateUserLocation(userId, { city, neighborhood });
}

export async function getUserRow(userId) {
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
  return row;
}

export function cookieJar() {
  const cookies = new Map();
  return {
    store(response) {
      const raw = response.headers.getSetCookie?.() ?? [];
      for (const entry of raw) {
        const [pair] = entry.split(";");
        const eqIndex = pair.indexOf("=");
        cookies.set(pair.slice(0, eqIndex), pair.slice(eqIndex + 1));
      }
    },
    header() {
      return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
    },
  };
}

export async function api(jar, path, { method = "GET", body } = {}) {
  const headers = { origin: BASE_URL };
  if (jar) headers.cookie = jar.header();
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  jar?.store(response);
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
}

export async function signUp(name) {
  const jar = cookieJar();
  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const result = await api(jar, "/api/auth/sign-up/email", {
    method: "POST",
    body: {
      name,
      email: `${name.toLowerCase()}-${stamp}@example.com`,
      password: "password1234",
    },
  });
  if (result.status !== 200) {
    throw new Error(`signup failed: ${JSON.stringify(result)}`);
  }
  await api(jar, "/api/me/location", {
    method: "PATCH",
    body: { city: "Addis Ababa", neighborhood: "Bole" },
  });
  return jar;
}

export async function ensureApiAvailable() {
  try {
    const response = await fetch(`${BASE_URL}/api/categories`);
    return response.ok;
  } catch {
    return false;
  }
}
