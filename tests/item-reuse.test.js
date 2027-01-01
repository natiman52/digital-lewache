import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { listing, offer, trade, tradeItem } from "@/db/schema";
import { getItem } from "@/services/items";
import { getListing } from "@/services/listings";
import { acceptOffer, getOffer } from "@/services/offers";
import { confirmTradeHandoff, getTrade } from "@/services/trades";
import {
  api,
  createOpenListing,
  createOwnedItem,
  createTestUser,
  ensureApiAvailable,
  getCategoryMap,
  itemInput,
  offerExistingItems,
  signUp,
} from "./helpers.js";

describe("item reuse and Variable tag", () => {
  let cats;

  before(async () => {
    cats = await getCategoryMap();
  });

  it("model: same item can sit on two listings and one offer without a uniqueness error", async () => {
    const owner = await createTestUser({ name: "ReuseOwner" });
    const bidder = await createTestUser({ name: "ReuseBidder" });
    const otherOwner = await createTestUser({ name: "ReuseOther" });
    const phone = await createOwnedItem(owner, "Shared Phone", [cats.phones, cats.apple]);
    const laptop = await createOwnedItem(bidder, "Bidder Laptop", [cats.laptops]);
    const tablet = await createOwnedItem(otherOwner, "Other Tablet", [cats.tablets]);

    const listingA = await createOpenListing(owner, [phone.id], "Phone listing A");
    const listingB = await createOpenListing(owner, [phone.id], "Phone listing B");
    const otherListing = await createOpenListing(otherOwner, [tablet.id], "Tablet listing");
    const pendingOffer = await offerExistingItems(owner, otherListing.id, [phone.id]);

    assert.equal(listingA.items[0].id, phone.id);
    assert.equal(listingB.items[0].id, phone.id);
    assert.equal(pendingOffer.items[0].id, phone.id);

    const tradeRows = await db
      .select()
      .from(tradeItem)
      .where(eq(tradeItem.itemId, phone.id));
    assert.equal(tradeRows.length, 0);

    const reused = await getItem(phone.id);
    assert.equal(reused.isVariable, true);
    assert.deepEqual(reused.tags, ["Variable"]);

    const unusedOfferItem = await getItem(laptop.id);
    assert.equal(unusedOfferItem.isVariable, false);
    assert.deepEqual(unusedOfferItem.tags, []);
  });

  it("model: Variable tag is absent when the item is only on one listing", async () => {
    const owner = await createTestUser({ name: "SingleOwner" });
    const phone = await createOwnedItem(owner, "Solo Phone", [cats.phones]);
    const listing = await createOpenListing(owner, [phone.id], "Solo listing");
    const loaded = listing.items[0];

    assert.equal(loaded.isVariable, false);
    assert.deepEqual(loaded.tags, []);
    assert.equal((await getItem(phone.id)).tags.includes("Variable"), false);
  });

  it("model: completing one trade marks the item traded and invalidates other listings and offers", async () => {
    const owner = await createTestUser({ name: "CascadeOwner" });
    const bidderA = await createTestUser({ name: "CascadeA" });
    const bidderB = await createTestUser({ name: "CascadeB" });
    const watcher = await createTestUser({ name: "CascadeWatch" });

    const phone = await createOwnedItem(owner, "Cascade Phone", [cats.phones]);
    const laptopA = await createOwnedItem(bidderA, "Cascade Laptop A", [cats.laptops]);
    const laptopB = await createOwnedItem(bidderB, "Cascade Laptop B", [cats.laptops]);
    const watchItem = await createOwnedItem(watcher, "Watch Camera", [cats.cameras]);

    const listingA = await createOpenListing(owner, [phone.id], "Cascade listing A");
    const listingB = await createOpenListing(owner, [phone.id], "Cascade listing B");
    const watcherListing = await createOpenListing(watcher, [watchItem.id], "Watcher listing");

    const offerA = await offerExistingItems(bidderA, listingA.id, [laptopA.id]);
    const offerB = await offerExistingItems(bidderB, listingB.id, [laptopB.id]);
    const offerOnWatcher = await offerExistingItems(owner, watcherListing.id, [phone.id]);

    const acceptedA = await acceptOffer(owner, offerA.id);
    const acceptedB = await acceptOffer(owner, offerB.id);

    await confirmTradeHandoff(owner, acceptedA.tradeId);
    await confirmTradeHandoff(bidderA, acceptedA.tradeId);

    const tradedPhone = await getItem(phone.id);
    assert.equal(tradedPhone.status, "traded");

    const leftoverListing = await getListing(listingB.id);
    assert.equal(leftoverListing.status, "unavailable");

    const leftoverOffer = await getOffer(offerB.id, owner);
    assert.equal(["declined", "accepted"].includes(leftoverOffer.status), true);

    const cancelledTrade = await getTrade(acceptedB.tradeId, owner);
    assert.equal(cancelledTrade.status, "cancelled");

    await assert.rejects(
      () => confirmTradeHandoff(owner, acceptedB.tradeId),
      (error) => error.code === "TRADE_NOT_RESERVED" || error.code === "ITEM_UNAVAILABLE",
    );

    const watcherOffer = await getOffer(offerOnWatcher.id, watcher);
    assert.equal(watcherOffer.status, "declined");

    await assert.rejects(
      () => createOpenListing(owner, [phone.id], "Reuse after trade"),
      (error) => error.code === "ITEM_UNAVAILABLE",
    );

    const [listingRow] = await db
      .select()
      .from(listing)
      .where(eq(listing.id, listingB.id));
    const [offerRow] = await db.select().from(offer).where(eq(offer.id, offerB.id));
    const [tradeRow] = await db
      .select()
      .from(trade)
      .where(eq(trade.id, acceptedB.tradeId));
    assert.equal(listingRow.status, "unavailable");
    assert.equal(tradeRow.status, "cancelled");
    assert.notEqual(offerRow.status, "pending");
  });

  it("api: reuse, Variable tag, and completion cascade are visible over HTTP", async () => {
    assert.equal(await ensureApiAvailable(), true, "API server must be running on port 3000");

    const owner = await signUp("ApiReuseOwner");
    const bidder = await signUp("ApiReuseBidder");
    const rival = await signUp("ApiReuseRival");
    const categories = await api(null, "/api/categories");
    const phones = categories.json.data.find((row) => row.slug === "phones").id;
    const laptops = categories.json.data.find((row) => row.slug === "laptops").id;

    const created = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Shared Phone", [phones]),
    });
    assert.equal(created.status, 201);
    const phoneId = created.json.data.id;
    assert.equal(created.json.data.isVariable, false);

    const listingA = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API listing A",
        description: "First listing using the shared phone.",
        want: { mode: "open_to_offers" },
        existingItemIds: [phoneId],
      },
    });
    const listingB = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API listing B",
        description: "Second listing using the shared phone.",
        want: { mode: "open_to_offers" },
        existingItemIds: [phoneId],
      },
    });
    assert.equal(listingA.status, 201);
    assert.equal(listingB.status, 201);
    assert.equal(listingB.json.data.items[0].isVariable, true);
    assert.deepEqual(listingB.json.data.items[0].tags, ["Variable"]);

    const bidderItem = await api(bidder, "/api/items", {
      method: "POST",
      body: itemInput("API Bidder Laptop", [laptops]),
    });
    const rivalItem = await api(rival, "/api/items", {
      method: "POST",
      body: itemInput("API Rival Laptop", [laptops]),
    });

    const offerA = await api(bidder, `/api/listings/${listingA.json.data.id}/offers`, {
      method: "POST",
      body: { existingItemIds: [bidderItem.json.data.id] },
    });
    const offerB = await api(rival, `/api/listings/${listingB.json.data.id}/offers`, {
      method: "POST",
      body: { existingItemIds: [rivalItem.json.data.id] },
    });
    assert.equal(offerA.status, 201);
    assert.equal(offerB.status, 201);

    const acceptedA = await api(owner, `/api/offers/${offerA.json.data.id}/accept`, {
      method: "POST",
    });
    const acceptedB = await api(owner, `/api/offers/${offerB.json.data.id}/accept`, {
      method: "POST",
    });
    assert.equal(acceptedA.status, 200);
    assert.equal(acceptedB.status, 200);

    await api(owner, `/api/trades/${acceptedA.json.data.tradeId}/complete`, { method: "POST" });
    const completed = await api(bidder, `/api/trades/${acceptedA.json.data.tradeId}/complete`, {
      method: "POST",
    });
    assert.equal(completed.json.data.status, "completed");

    const leftover = await api(owner, `/api/listings/${listingB.json.data.id}`);
    assert.equal(leftover.json.data.status, "unavailable");

    const blocked = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API reuse after complete",
        description: "This listing should fail because the phone was traded.",
        want: { mode: "open_to_offers" },
        existingItemIds: [phoneId],
      },
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.error.code, "ITEM_UNAVAILABLE");

    const secondComplete = await api(owner, `/api/trades/${acceptedB.json.data.tradeId}/complete`, {
      method: "POST",
    });
    assert.equal(secondComplete.status, 409);
  });
});
