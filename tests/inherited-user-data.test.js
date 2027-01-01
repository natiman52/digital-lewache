import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { getListing } from "@/services/listings";
import { acceptOffer, getOffer } from "@/services/offers";
import { confirmTradeHandoff, submitReview } from "@/services/trades";
import { updateUserLocation } from "@/services/users";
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

describe("inherited location and rating", () => {
  let cats;

  before(async () => {
    cats = await getCategoryMap();
  });

  it("model: listing and offer responses follow the current owner location", async () => {
    const owner = await createTestUser({ name: "LocOwner", city: "Addis Ababa" });
    const bidder = await createTestUser({ name: "LocBidder", city: "Adama" });
    const phone = await createOwnedItem(owner, "Location Phone", [cats.phones]);
    const laptop = await createOwnedItem(bidder, "Location Laptop", [cats.laptops]);
    const listing = await createOpenListing(owner, [phone.id], "Location listing");
    const pending = await offerExistingItems(bidder, listing.id, [laptop.id]);

    assert.equal(listing.location.city, "Addis Ababa");
    assert.equal(pending.location.city, "Adama");

    await updateUserLocation(owner, { city: "Hawassa", neighborhood: "Tabor" });
    await updateUserLocation(bidder, { city: "Bahir Dar", neighborhood: "Kebele 14" });

    const listingAfter = await getListing(listing.id);
    const offerAfter = await getOffer(pending.id, owner);
    assert.equal(listingAfter.location.city, "Hawassa");
    assert.equal(listingAfter.location.neighborhood, "Tabor");
    assert.equal(offerAfter.location.city, "Bahir Dar");
  });

  it("model: listing and offer expose average rating and review count after a completed trade", async () => {
    const owner = await createTestUser({ name: "RateOwner" });
    const bidder = await createTestUser({ name: "RateBidder" });
    const phone = await createOwnedItem(owner, "Rated Phone", [cats.phones]);
    const laptop = await createOwnedItem(bidder, "Rated Laptop", [cats.laptops]);
    const listing = await createOpenListing(owner, [phone.id], "Rated listing");
    const pending = await offerExistingItems(bidder, listing.id, [laptop.id], "Trade please");
    const accepted = await acceptOffer(owner, pending.id);

    await confirmTradeHandoff(owner, accepted.tradeId);
    await confirmTradeHandoff(bidder, accepted.tradeId);
    await submitReview(bidder, accepted.tradeId, { score: 4, comment: "Good trade" });
    await submitReview(owner, accepted.tradeId, { score: 5, comment: "Smooth" });

    const laterPhone = await createOwnedItem(owner, "Later Phone", [cats.phones]);
    const laterLaptop = await createOwnedItem(bidder, "Later Laptop", [cats.laptops]);
    const laterListing = await createOpenListing(owner, [laterPhone.id], "Later listing");
    const laterOffer = await offerExistingItems(bidder, laterListing.id, [laterLaptop.id]);

    assert.equal(laterListing.rating.average, 4);
    assert.equal(laterListing.rating.count, 1);
    assert.equal(laterOffer.rating.average, 5);
    assert.equal(laterOffer.rating.count, 1);
  });

  it("api: location updates and ratings appear on listing and offer payloads", async () => {
    assert.equal(await ensureApiAvailable(), true, "API server must be running on port 3000");
    const owner = await signUp("ApiLocOwner");
    const bidder = await signUp("ApiLocBidder");
    const categories = await api(null, "/api/categories");
    const phones = categories.json.data.find((row) => row.slug === "phones").id;
    const laptops = categories.json.data.find((row) => row.slug === "laptops").id;

    const phone = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Location Phone", [phones]),
    });
    const laptop = await api(bidder, "/api/items", {
      method: "POST",
      body: itemInput("API Location Laptop", [laptops]),
    });
    const listing = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API location listing",
        description: "Listing used to verify inherited location and rating.",
        want: { mode: "open_to_offers" },
        existingItemIds: [phone.json.data.id],
      },
    });
    assert.equal(listing.json.data.location.city, "Addis Ababa");
    assert.equal(listing.json.data.rating.count, 0);

    await api(owner, "/api/me/location", {
      method: "PATCH",
      body: { city: "Hawassa", neighborhood: "Tabor" },
    });
    const moved = await api(owner, `/api/listings/${listing.json.data.id}`);
    assert.equal(moved.json.data.location.city, "Hawassa");

    const offer = await api(bidder, `/api/listings/${listing.json.data.id}/offers`, {
      method: "POST",
      body: { existingItemIds: [laptop.json.data.id] },
    });
    assert.equal(offer.json.data.location.city, "Addis Ababa");
    assert.equal(offer.json.data.rating.count, 0);

    const accepted = await api(owner, `/api/offers/${offer.json.data.id}/accept`, {
      method: "POST",
    });
    await api(owner, `/api/trades/${accepted.json.data.tradeId}/complete`, { method: "POST" });
    await api(bidder, `/api/trades/${accepted.json.data.tradeId}/complete`, { method: "POST" });
    await api(bidder, `/api/trades/${accepted.json.data.tradeId}/reviews`, {
      method: "POST",
      body: { score: 5, comment: "Great" },
    });

    const nextPhone = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Rated Phone", [phones]),
    });
    const nextListing = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API rated listing",
        description: "Listing used to verify inherited rating after review.",
        want: { mode: "open_to_offers" },
        existingItemIds: [nextPhone.json.data.id],
      },
    });
    assert.equal(nextListing.json.data.rating.average, 5);
    assert.equal(nextListing.json.data.rating.count, 1);
  });
});
