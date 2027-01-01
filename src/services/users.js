import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { listing, user } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { validateLocation } from "@/lib/validation";
import { publicUser } from "./serialize.js";

export async function getUserProfile(userId) {
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
  if (!row) {
    throw new AppError("USER_NOT_FOUND", "User not found", 404);
  }
  return publicUser(row);
}

export async function requireUserLocation(userId, client = db) {
  const [row] = await client.select().from(user).where(eq(user.id, userId)).limit(1);
  if (!row) {
    throw new AppError("USER_NOT_FOUND", "User not found", 404);
  }
  if (!row.city) {
    throw new AppError(
      "LOCATION_REQUIRED",
      "Set your city before creating listings or offers. Listings inherit this location.",
      400,
    );
  }
  return row;
}

export async function updateUserLocation(userId, input) {
  const location = validateLocation(input ?? {});
  const [existing] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
  if (!existing) {
    throw new AppError("USER_NOT_FOUND", "User not found", 404);
  }

  const patch = {
    city: location.city,
    neighborhood:
      input?.neighborhood === undefined
        ? existing.neighborhood
        : location.neighborhood,
  };

  if (input?.latitude !== undefined || input?.longitude !== undefined) {
    patch.latitude = location.latitude == null ? null : String(location.latitude);
    patch.longitude =
      location.longitude == null ? null : String(location.longitude);
  }

  await db.update(user).set(patch).where(eq(user.id, userId));

  return getUserProfile(userId);
}

export async function clearUserLocation(userId) {
  const openListings = await db
    .select({ id: listing.id })
    .from(listing)
    .where(and(eq(listing.ownerId, userId), eq(listing.status, "open")))
    .limit(1);

  if (openListings.length > 0) {
    throw new AppError(
      "LOCATION_LOCKED",
      "Keep a location while you have open listings. Listings inherit your current location.",
      409,
    );
  }

  await db
    .update(user)
    .set({
      city: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
    })
    .where(eq(user.id, userId));

  return getUserProfile(userId);
}
