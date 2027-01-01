import { and, avg, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  item,
  listing,
  offer,
  review,
  trade,
  tradeItem,
  user,
} from "@/db/schema";
import { AppError } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { validateReview } from "@/lib/validation";
import { cascadeCompletedItems } from "./cascade.js";
import { loadItemsByIds, loadUsersByIds } from "./catalog.js";
import { notify } from "./notifications.js";
import { publicUser } from "./serialize.js";

async function hydrateTrade(tradeId, client = db) {
  const [row] = await client.select().from(trade).where(eq(trade.id, tradeId)).limit(1);
  if (!row) {
    throw new AppError("TRADE_NOT_FOUND", "Trade not found", 404);
  }

  const joins = await client
    .select()
    .from(tradeItem)
    .where(eq(tradeItem.tradeId, tradeId));
  const items = await loadItemsByIds(
    joins.map((join) => join.itemId),
    client,
  );
  const itemMap = new Map(items.map((entry) => [entry.id, entry]));
  const users = await loadUsersByIds([row.listerId, row.offererId], client);
  const reviews = await client.select().from(review).where(eq(review.tradeId, tradeId));

  return {
    id: row.id,
    listingId: row.listingId,
    offerId: row.offerId,
    status: row.status,
    listerConfirmed: Boolean(row.listerConfirmed),
    offererConfirmed: Boolean(row.offererConfirmed),
    lister: publicUser(users.get(row.listerId)),
    offerer: publicUser(users.get(row.offererId)),
    listingItems: joins
      .filter((join) => join.side === "listing")
      .map((join) => itemMap.get(join.itemId))
      .filter(Boolean),
    offerItems: joins
      .filter((join) => join.side === "offer")
      .map((join) => itemMap.get(join.itemId))
      .filter(Boolean),
    reviews: reviews.map((entry) => ({
      id: entry.id,
      reviewerId: entry.reviewerId,
      revieweeId: entry.revieweeId,
      score: entry.score,
      comment: entry.comment,
      createdAt: entry.createdAt,
    })),
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function assertParticipant(tradeRow, userId) {
  if (tradeRow.listerId !== userId && tradeRow.offererId !== userId) {
    throw new AppError("FORBIDDEN", "Only trade participants can do this", 403);
  }
}

async function recomputeRating(tx, userId) {
  const [stats] = await tx
    .select({
      average: avg(review.score),
      total: count(review.id),
    })
    .from(review)
    .where(eq(review.revieweeId, userId));

  await tx
    .update(user)
    .set({
      ratingAverage: stats?.average == null ? "0.00" : Number(stats.average).toFixed(2),
      ratingCount: Number(stats?.total ?? 0),
    })
    .where(eq(user.id, userId));
}

export async function getTrade(tradeId, userId) {
  const [row] = await db.select().from(trade).where(eq(trade.id, tradeId)).limit(1);
  if (!row) {
    throw new AppError("TRADE_NOT_FOUND", "Trade not found", 404);
  }
  assertParticipant(row, userId);
  return hydrateTrade(tradeId);
}

export async function confirmTradeHandoff(userId, tradeId) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(trade)
      .where(eq(trade.id, tradeId))
      .for("update");
    if (!row) {
      throw new AppError("TRADE_NOT_FOUND", "Trade not found", 404);
    }
    assertParticipant(row, userId);
    if (row.status !== "reserved") {
      throw new AppError("TRADE_NOT_RESERVED", "This trade is not awaiting handoff", 409);
    }

    const patch =
      row.listerId === userId
        ? { listerConfirmed: true }
        : { offererConfirmed: true };

    await tx.update(trade).set(patch).where(eq(trade.id, tradeId));

    const listerConfirmed = row.listerId === userId ? true : row.listerConfirmed;
    const offererConfirmed = row.offererId === userId ? true : row.offererConfirmed;

    if (listerConfirmed && offererConfirmed) {
      const joins = await tx
        .select()
        .from(tradeItem)
        .where(eq(tradeItem.tradeId, tradeId));
      const itemIds = joins.map((join) => join.itemId);
      const lockedItems =
        itemIds.length === 0
          ? []
          : await tx
              .select()
              .from(item)
              .where(inArray(item.id, [...itemIds].sort()))
              .for("update");

      if (lockedItems.some((entry) => entry.status === "traded")) {
        throw new AppError(
          "ITEM_UNAVAILABLE",
          "This trade cannot complete because one of its items was already traded",
          409,
        );
      }

      const now = new Date();
      await tx
        .update(trade)
        .set({ status: "completed", completedAt: now })
        .where(eq(trade.id, tradeId));
      await tx
        .update(listing)
        .set({ status: "completed" })
        .where(eq(listing.id, row.listingId));
      await tx
        .update(offer)
        .set({ status: "completed" })
        .where(eq(offer.id, row.offerId));

      await cascadeCompletedItems(tx, {
        tradeId,
        listingId: row.listingId,
        itemIds,
      });

      await notify(tx, {
        userId: row.listerId,
        type: "trade_completed",
        title: "Trade completed",
        body: "Both sides confirmed the handoff. You can now leave a rating.",
        payload: { tradeId },
      });
      await notify(tx, {
        userId: row.offererId,
        type: "trade_completed",
        title: "Trade completed",
        body: "Both sides confirmed the handoff. You can now leave a rating.",
        payload: { tradeId },
      });
    }
  });

  return hydrateTrade(tradeId);
}

export async function submitReview(userId, tradeId, input) {
  const data = validateReview(input);

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(trade)
      .where(eq(trade.id, tradeId))
      .for("update");
    if (!row) {
      throw new AppError("TRADE_NOT_FOUND", "Trade not found", 404);
    }
    assertParticipant(row, userId);
    if (row.status !== "completed") {
      throw new AppError(
        "TRADE_NOT_COMPLETED",
        "Ratings can be submitted only after the exchange is completed",
        409,
      );
    }

    const [existing] = await tx
      .select({ id: review.id })
      .from(review)
      .where(and(eq(review.tradeId, tradeId), eq(review.reviewerId, userId)))
      .limit(1);
    if (existing) {
      throw new AppError("REVIEW_EXISTS", "You already rated this exchange", 409);
    }

    const revieweeId = row.listerId === userId ? row.offererId : row.listerId;
    await tx.insert(review).values({
      id: createId(),
      tradeId,
      reviewerId: userId,
      revieweeId,
      score: data.score,
      comment: data.comment,
    });
    await recomputeRating(tx, revieweeId);
  });

  return hydrateTrade(tradeId);
}
