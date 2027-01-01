import { AppError } from "@/lib/errors";
import {
  ITEM_CONDITIONS,
  MAX_BUNDLE_ITEMS,
  MAX_ITEM_CATEGORIES,
  MAX_ITEM_IMAGES,
  MIN_ITEM_IMAGES,
  USAGE_DURATIONS,
  WANT_MODES,
} from "@/lib/constants";

function fail(code, message, details) {
  throw new AppError(code, message, 400, details);
}

export function requireString(value, field, { min = 1, max = 255 } = {}) {
  if (typeof value !== "string") {
    fail("VALIDATION_ERROR", `${field} is required`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    fail("VALIDATION_ERROR", `${field} must be at least ${min} characters`, {
      field,
    });
  }
  if (trimmed.length > max) {
    fail("VALIDATION_ERROR", `${field} must be at most ${max} characters`, {
      field,
    });
  }
  return trimmed;
}

export function optionalString(value, field, { max = 255 } = {}) {
  if (value == null || value === "") return null;
  return requireString(value, field, { min: 1, max });
}

export function requireEnum(value, field, allowed) {
  if (!allowed.includes(value)) {
    fail("VALIDATION_ERROR", `${field} must be one of: ${allowed.join(", ")}`, {
      field,
      allowed,
    });
  }
  return value;
}

export function optionalEnum(value, field, allowed) {
  if (value == null || value === "") return null;
  return requireEnum(value, field, allowed);
}

function isValidImageUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) return trimmed.length > 1 && trimmed.length <= 2048;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateImages(
  images,
  { requireAtLeastOne = true, assignDefaultPrimary = true } = {},
) {
  if (!Array.isArray(images)) {
    fail("VALIDATION_ERROR", "images must be an array", { field: "images" });
  }
  if (requireAtLeastOne && images.length < MIN_ITEM_IMAGES) {
    fail(
      "IMAGE_MIN",
      `Each item needs at least ${MIN_ITEM_IMAGES} image`,
      { min: MIN_ITEM_IMAGES },
    );
  }
  if (images.length > MAX_ITEM_IMAGES) {
    fail(
      "IMAGE_LIMIT",
      `An item can have at most ${MAX_ITEM_IMAGES} images`,
      { max: MAX_ITEM_IMAGES, received: images.length },
    );
  }

  const normalized = images.map((image, index) => {
    const url = typeof image === "string" ? image : image?.url;
    if (!isValidImageUrl(url)) {
      fail("VALIDATION_ERROR", `images[${index}] must be a valid http(s) or site URL`, {
        field: "images",
        index,
      });
    }
    return {
      url: url.trim(),
      isPrimary: Boolean(typeof image === "object" && image?.isPrimary),
    };
  });

  const urls = new Set(normalized.map((image) => image.url));
  if (urls.size !== normalized.length) {
    fail("VALIDATION_ERROR", "Duplicate image URLs are not allowed on the same item");
  }

  const primaryCount = normalized.filter((image) => image.isPrimary).length;
  if (primaryCount > 1) {
    fail("VALIDATION_ERROR", "Only one image can be marked as the primary thumbnail");
  }
  if (assignDefaultPrimary && normalized.length > 0 && primaryCount === 0) {
    normalized[0].isPrimary = true;
  }

  return normalized.map((image, sortOrder) => ({ ...image, sortOrder }));
}

export function validateCategoryIds(categoryIds) {
  if (!Array.isArray(categoryIds) || categoryIds.length < 1) {
    fail("VALIDATION_ERROR", "Each item needs at least one category", {
      field: "categoryIds",
    });
  }
  if (categoryIds.length > MAX_ITEM_CATEGORIES) {
    fail(
      "VALIDATION_ERROR",
      `An item can have at most ${MAX_ITEM_CATEGORIES} categories`,
    );
  }
  const unique = [...new Set(categoryIds)];
  if (unique.some((id) => typeof id !== "string" || !id.trim())) {
    fail("VALIDATION_ERROR", "categoryIds must be a list of category IDs");
  }
  if (unique.length !== categoryIds.length) {
    fail("VALIDATION_ERROR", "Duplicate categories are not allowed on the same item");
  }
  return unique;
}

export function validateItemInput(input, { partial = false } = {}) {
  if (!input || typeof input !== "object") {
    fail("VALIDATION_ERROR", "Item payload must be an object");
  }

  const result = {};

  if (!partial || input.name !== undefined) {
    result.name = requireString(input.name, "name", { min: 2, max: 160 });
  }
  if (!partial || input.details !== undefined) {
    result.details = requireString(input.details, "details", { min: 8, max: 5000 });
  }
  if (!partial || input.condition !== undefined) {
    result.condition = requireEnum(input.condition, "condition", ITEM_CONDITIONS);
  }
  if (!partial || input.usageDuration !== undefined) {
    result.usageDuration = optionalEnum(
      input.usageDuration,
      "usageDuration",
      USAGE_DURATIONS,
    );
  }
  if (!partial || input.categoryIds !== undefined) {
    result.categoryIds = validateCategoryIds(input.categoryIds);
  }
  if (!partial || input.images !== undefined) {
    result.images = validateImages(input.images);
  }

  return result;
}

export function validateWant(want) {
  if (!want || typeof want !== "object") {
    fail("VALIDATION_ERROR", "want is required");
  }
  const mode = requireEnum(want.mode, "want.mode", WANT_MODES);
  const desiredItemName = optionalString(want.desiredItemName, "want.desiredItemName", {
    max: 160,
  });
  const desiredDetails = optionalString(want.desiredDetails, "want.desiredDetails", {
    max: 2000,
  });
  const categoryIds = Array.isArray(want.categoryIds)
    ? [...new Set(want.categoryIds.filter((id) => typeof id === "string" && id.trim()))]
    : [];

  if (mode === "specific_item" && !desiredItemName) {
    fail("VALIDATION_ERROR", "desiredItemName is required when looking for a specific item");
  }
  if (mode === "categories" && categoryIds.length < 1) {
    fail("VALIDATION_ERROR", "At least one preferred category is required");
  }

  return { mode, desiredItemName, desiredDetails, categoryIds };
}

export function validateBundleIds(ids, field) {
  if (!Array.isArray(ids)) {
    fail("VALIDATION_ERROR", `${field} must be an array`);
  }
  const unique = [...new Set(ids)];
  if (unique.some((id) => typeof id !== "string" || !id.trim())) {
    fail("VALIDATION_ERROR", `${field} must contain item IDs`);
  }
  return unique;
}

export function assertBundleSize(count) {
  if (count < 1) {
    fail("VALIDATION_ERROR", "A listing or offer must include at least one item");
  }
  if (count > MAX_BUNDLE_ITEMS) {
    fail(
      "VALIDATION_ERROR",
      `A listing or offer can include at most ${MAX_BUNDLE_ITEMS} items`,
    );
  }
}

export function validateLocation(input) {
  const city = requireString(input.city, "city", { min: 2, max: 120 });
  const neighborhood = optionalString(input.neighborhood, "neighborhood", {
    max: 120,
  });

  let latitude = null;
  let longitude = null;
  if (input.latitude != null || input.longitude != null) {
    latitude = Number(input.latitude);
    longitude = Number(input.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      fail("VALIDATION_ERROR", "latitude must be between -90 and 90");
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      fail("VALIDATION_ERROR", "longitude must be between -180 and 180");
    }
  }

  return { city, neighborhood, latitude, longitude };
}

export function validateOfferMessage(message) {
  return optionalString(message, "message", { max: 2000 });
}

export function validateReview(input) {
  const score = Number(input?.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    fail("VALIDATION_ERROR", "score must be an integer from 1 to 5");
  }
  return {
    score,
    comment: optionalString(input?.comment, "comment", { max: 2000 }),
  };
}
