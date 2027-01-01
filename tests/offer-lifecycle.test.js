import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { acceptOffer, declineOffer, getOffer, submitOffer, withdrawOffer } from "@/services/offers";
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

describe("exchange offer lifecycle", () => {
  let cats;

  before(async () => {
    cats = await getCategoryMap();
  });

  it("model: blocks self-offers and accepts mixed existing plus new items", async () => {
    const owner = await createTestUser({ name: "OfferOwner" });
    const bidder = await createTestUser({ name: "OfferBidder" });
    const phone = await createOwnedItem(owner, "Offer Phone", [cats.phones]);
    const existingLaptop = await createOwnedItem(bidder, "Existing Laptop", [cats.laptops]);
    const listing = await createOpenListing(owner, [phone.id], "Offer listing");

    await assert.rejects(
      () =>
        submitOffer(owner, listing.id, {
          items: [itemInput("Owner Laptop", [cats.laptops])],
        }),
      (error) => error.code === "SELF_OFFER",
    );

    const mixed = await submitOffer(bidder, listing.id, {
      message: "Laptop plus mouse",
      existingItemIds: [existingLaptop.id],
      items: [itemInput("Offer Mouse", [cats.electronics])],
    });
    assert.equal(mixed.status, "pending");
    assert.equal(mixed.items.length, 2);
    assert.equal(mixed.items.some((item) => item.id === existingLaptop.id), true);
    assert.equal(mixed.items.some((item) => item.name === "Offer Mouse"), true);
  });

  it("model: pending offers can be declined, withdrawn, accepted, then completed", async () => {
    const owner = await createTestUser({ name: "LifeOwner" });
    const bidderA = await createTestUser({ name: "LifeA" });
    const bidderB = await createTestUser({ name: "LifeB" });
    const bidderC = await createTestUser({ name: "LifeC" });
    const phone = await createOwnedItem(owner, "Life Phone", [cats.phones]);
    const listing = await createOpenListing(owner, [phone.id], "Lifecycle listing");

    const offerA = await submitOffer(bidderA, listing.id, {
      items: [itemInput("Life Laptop A", [cats.laptops])],
    });
    const declined = await declineOffer(owner, offerA.id);
    assert.equal(declined.status, "declined");

    const offerB = await submitOffer(bidderB, listing.id, {
      items: [itemInput("Life Laptop B", [cats.laptops])],
    });
    const withdrawn = await withdrawOffer(bidderB, offerB.id);
    assert.equal(withdrawn.status, "withdrawn");

    const offerC = await submitOffer(bidderC, listing.id, {
      items: [itemInput("Life Laptop C", [cats.laptops])],
    });
    const accepted = await acceptOffer(owner, offerC.id);
    assert.equal(accepted.offer.status, "accepted");

    await confirmTradeHandoff(owner, accepted.tradeId);
    const completed = await confirmTradeHandoff(bidderC, accepted.tradeId);
    assert.equal(completed.status, "completed");
    assert.equal((await getOffer(offerC.id, owner)).status, "completed");
    assert.equal((await getTrade(accepted.tradeId, owner)).status, "completed");
  });

  it("model: strangers cannot accept, decline, or withdraw someone else's offer", async () => {
    const owner = await createTestUser({ name: "AuthOwner" });
    const bidder = await createTestUser({ name: "AuthBidder" });
    const stranger = await createTestUser({ name: "AuthStranger" });
    const phone = await createOwnedItem(owner, "Auth Phone", [cats.phones]);
    const laptop = await createOwnedItem(bidder, "Auth Laptop", [cats.laptops]);
    const listing = await createOpenListing(owner, [phone.id], "Auth listing");
    const pending = await offerExistingItems(bidder, listing.id, [laptop.id]);

    await assert.rejects(
      () => acceptOffer(stranger, pending.id),
      (error) => error.code === "FORBIDDEN",
    );
    await assert.rejects(
      () => declineOffer(stranger, pending.id),
      (error) => error.code === "FORBIDDEN",
    );
    await assert.rejects(
      () => withdrawOffer(stranger, pending.id),
      (error) => error.code === "FORBIDDEN",
    );
    await assert.rejects(
      () => acceptOffer(bidder, pending.id),
      (error) => error.code === "FORBIDDEN",
    );
  });

  it("api: self-offer, mixed items, status transitions, and unauthorized actions", async () => {
    assert.equal(await ensureApiAvailable(), true, "API server must be running on port 3000");
    const owner = await signUp("ApiLifeOwner");
    const bidder = await signUp("ApiLifeBidder");
    const stranger = await signUp("ApiLifeStranger");
    const categories = await api(null, "/api/categories");
    const phones = categories.json.data.find((row) => row.slug === "phones").id;
    const laptops = categories.json.data.find((row) => row.slug === "laptops").id;
    const electronics = categories.json.data.find((row) => row.slug === "electronics").id;

    const phone = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Life Phone", [phones]),
    });
    const listing = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API lifecycle listing",
        description: "Listing used to verify offer lifecycle rules.",
        want: { mode: "open_to_offers" },
        existingItemIds: [phone.json.data.id],
      },
    });

    const selfOffer = await api(owner, `/api/listings/${listing.json.data.id}/offers`, {
      method: "POST",
      body: { items: [itemInput("API Owner Laptop", [laptops])] },
    });
    assert.equal(selfOffer.status, 403);
    assert.equal(selfOffer.json.error.code, "SELF_OFFER");

    const existing = await api(bidder, "/api/items", {
      method: "POST",
      body: itemInput("API Existing Laptop", [laptops]),
    });
    const mixed = await api(bidder, `/api/listings/${listing.json.data.id}/offers`, {
      method: "POST",
      body: {
        message: "Laptop and mouse",
        existingItemIds: [existing.json.data.id],
        items: [itemInput("API Offer Mouse", [electronics])],
      },
    });
    assert.equal(mixed.status, 201);
    assert.equal(mixed.json.data.status, "pending");
    assert.equal(mixed.json.data.items.length, 2);

    const strangerAccept = await api(stranger, `/api/offers/${mixed.json.data.id}/accept`, {
      method: "POST",
    });
    const strangerDecline = await api(stranger, `/api/offers/${mixed.json.data.id}/decline`, {
      method: "POST",
    });
    const strangerWithdraw = await api(stranger, `/api/offers/${mixed.json.data.id}/withdraw`, {
      method: "POST",
    });
    assert.equal(strangerAccept.status, 403);
    assert.equal(strangerDecline.status, 403);
    assert.equal(strangerWithdraw.status, 403);

    const withdrawn = await api(bidder, `/api/offers/${mixed.json.data.id}/withdraw`, {
      method: "POST",
    });
    assert.equal(withdrawn.json.data.status, "withdrawn");

    const second = await api(bidder, `/api/listings/${listing.json.data.id}/offers`, {
      method: "POST",
      body: { existingItemIds: [existing.json.data.id] },
    });
    const declined = await api(owner, `/api/offers/${second.json.data.id}/decline`, {
      method: "POST",
    });
    assert.equal(declined.json.data.status, "declined");

    const third = await api(bidder, `/api/listings/${listing.json.data.id}/offers`, {
      method: "POST",
      body: { existingItemIds: [existing.json.data.id] },
    });
    const accepted = await api(owner, `/api/offers/${third.json.data.id}/accept`, {
      method: "POST",
    });
    assert.equal(accepted.json.data.offer.status, "accepted");

    await api(owner, `/api/trades/${accepted.json.data.tradeId}/complete`, { method: "POST" });
    const completed = await api(bidder, `/api/trades/${accepted.json.data.tradeId}/complete`, {
      method: "POST",
    });
    assert.equal(completed.json.data.status, "completed");
  });
});
