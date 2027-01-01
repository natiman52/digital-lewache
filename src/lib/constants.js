export const ITEM_CONDITIONS = ["new", "like_new", "used_good", "used_fair"];

export const USAGE_DURATIONS = [
  "under_6_months",
  "6_months",
  "1_year",
  "2_plus_years",
];

export const WANT_MODES = ["specific_item", "categories", "open_to_offers"];

export const LISTING_STATUSES = [
  "open",
  "matched",
  "closed",
  "cancelled",
  "completed",
  "unavailable",
];

export const VARIABLE_TAG = "Variable";

export const OFFER_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
  "completed",
];

export const MIN_ITEM_IMAGES = 1;
export const MAX_ITEM_IMAGES = 8;
export const MAX_BUNDLE_ITEMS = 10;
export const MAX_ITEM_CATEGORIES = 8;
export const OFFER_TTL_DAYS = 14;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export const DEFAULT_CATEGORIES = [
  { name: "Electronics", slug: "electronics" },
  { name: "Phones", slug: "phones", parentSlug: "electronics" },
  { name: "Tablets", slug: "tablets", parentSlug: "electronics" },
  { name: "Laptops", slug: "laptops", parentSlug: "electronics" },
  { name: "Audio", slug: "audio", parentSlug: "electronics" },
  { name: "Cameras", slug: "cameras", parentSlug: "electronics" },
  { name: "Gaming", slug: "gaming", parentSlug: "electronics" },
  { name: "Apple", slug: "apple" },
  { name: "Home", slug: "home" },
  { name: "Furniture", slug: "furniture", parentSlug: "home" },
  { name: "Appliances", slug: "appliances", parentSlug: "home" },
  { name: "Fashion", slug: "fashion" },
  { name: "Clothing", slug: "clothing", parentSlug: "fashion" },
  { name: "Shoes", slug: "shoes", parentSlug: "fashion" },
  { name: "Sports", slug: "sports" },
  { name: "Books", slug: "books" },
  { name: "Music", slug: "music" },
  { name: "Vehicles", slug: "vehicles" },
  { name: "Bikes", slug: "bikes", parentSlug: "vehicles" },
  { name: "Other", slug: "other" },
];
