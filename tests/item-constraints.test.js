import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createItem, getItem } from "@/services/items";
import { listListings } from "@/services/listings";
import {
  api,
  createOpenListing,
  createOwnedItem,
  createTestUser,
  ensureApiAvailable,
  getCategoryMap,
  itemInput,
  signUp,
} from "./helpers.js";

describe("item constraints and specs", () => {
  let cats;

  before(async () => {
    cats = await getCategoryMap();
  });

  it("model: allows 8 images and rejects a 9th image", async () => {
    const owner = await createTestUser({ name: "ImageOwner" });
    const eight = Array.from({ length: 8 }, (_, index) => ({
      url: `https://example.com/eight-${index}.jpg`,
      isPrimary: index === 0,
    }));

    const created = await createItem(
      owner,
      itemInput("Eight Photos", [cats.electronics], { images: eight }),
    );
    assert.equal(created.images.length, 8);

    await assert.rejects(
      () =>
        createItem(
          owner,
          itemInput("Nine Photos", [cats.electronics], {
            images: [...eight, { url: "https://example.com/nine.jpg" }],
          }),
        ),
      (error) => error.code === "IMAGE_LIMIT",
    );
  });

  it("model: stores multiple categories, condition, and optional usage duration", async () => {
    const owner = await createTestUser({ name: "SpecOwner" });
    const withDuration = await createOwnedItem(
      owner,
      "Duration Phone",
      [cats.phones, cats.apple, cats.electronics],
      { condition: "like_new", usageDuration: "6_months" },
    );
    const withoutDuration = await createItem(owner, {
      ...itemInput("No Duration Tablet", [cats.tablets], { condition: "new" }),
      usageDuration: null,
    });

    assert.equal(withDuration.categories.length, 3);
    assert.equal(withDuration.condition, "like_new");
    assert.equal(withDuration.usageDuration, "6_months");
    assert.equal(withoutDuration.usageDuration, null);

    await createOpenListing(owner, [withDuration.id], "Like new phone listing");
    await createOpenListing(owner, [withoutDuration.id], "New tablet listing");

    const byCondition = await listListings({
      ownerId: owner,
      condition: "like_new",
      status: "open",
    });
    assert.equal(byCondition.data.some((row) => row.items[0].id === withDuration.id), true);
    assert.equal(byCondition.data.some((row) => row.items[0].id === withoutDuration.id), false);

    const byDuration = await listListings({
      ownerId: owner,
      usageDuration: "6_months",
      status: "open",
    });
    assert.equal(byDuration.data.some((row) => row.items[0].id === withDuration.id), true);
    assert.equal((await getItem(withoutDuration.id)).usageDuration, null);
  });

  it("api: enforces image limits and returns categories, condition, and usage duration", async () => {
    assert.equal(await ensureApiAvailable(), true, "API server must be running on port 3000");
    const owner = await signUp("ApiSpecOwner");
    const categories = await api(null, "/api/categories");
    const phones = categories.json.data.find((row) => row.slug === "phones").id;
    const apple = categories.json.data.find((row) => row.slug === "apple").id;

    const eight = Array.from({ length: 8 }, (_, index) => `https://example.com/api-eight-${index}.jpg`);
    const allowed = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Eight", [phones, apple], {
        images: eight,
        condition: "used_fair",
        usageDuration: "2_plus_years",
      }),
    });
    assert.equal(allowed.status, 201);
    assert.equal(allowed.json.data.images.length, 8);
    assert.equal(allowed.json.data.categories.length, 2);
    assert.equal(allowed.json.data.condition, "used_fair");
    assert.equal(allowed.json.data.usageDuration, "2_plus_years");

    const ninth = await api(owner, `/api/items/${allowed.json.data.id}/images`, {
      method: "POST",
      body: { url: "https://example.com/api-ninth.jpg" },
    });
    assert.equal(ninth.status, 400);
    assert.equal(ninth.json.error.code, "IMAGE_LIMIT");

    const rejected = await api(owner, "/api/items", {
      method: "POST",
      body: itemInput("API Nine", [phones], {
        images: [...eight, "https://example.com/api-create-ninth.jpg"],
      }),
    });
    assert.equal(rejected.status, 400);
    assert.equal(rejected.json.error.code, "IMAGE_LIMIT");

    const listing = await api(owner, "/api/listings", {
      method: "POST",
      body: {
        title: "API spec listing",
        description: "Listing used to filter by condition and usage duration.",
        want: { mode: "open_to_offers" },
        existingItemIds: [allowed.json.data.id],
      },
    });
    assert.equal(listing.status, 201);

    const filtered = await api(
      owner,
      `/api/listings?ownerId=${listing.json.data.owner.id}&condition=used_fair&usageDuration=2_plus_years`,
    );
    assert.equal(
      filtered.json.data.some((row) => row.id === listing.json.data.id),
      true,
    );
  });
});
