import { relations } from "drizzle-orm";
import {
  boolean,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

const createdAt = () => timestamp("created_at", { fsp: 3 }).defaultNow().notNull();

const updatedAt = () =>
  timestamp("updated_at", { fsp: 3 })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull();

export const itemConditionEnum = mysqlEnum("item_condition", [
  "new",
  "like_new",
  "used_good",
  "used_fair",
]);

export const usageDurationEnum = mysqlEnum("usage_duration", [
  "under_6_months",
  "6_months",
  "1_year",
  "2_plus_years",
]);

export const itemStatusEnum = mysqlEnum("item_status", [
  "available",
  "reserved",
  "traded",
  "archived",
]);

export const listingStatusEnum = mysqlEnum("listing_status", [
  "open",
  "matched",
  "closed",
  "cancelled",
  "completed",
  "unavailable",
]);

export const wantModeEnum = mysqlEnum("want_mode", [
  "specific_item",
  "categories",
  "open_to_offers",
]);

export const offerStatusEnum = mysqlEnum("offer_status", [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
  "completed",
]);

export const tradeStatusEnum = mysqlEnum("trade_status", [
  "reserved",
  "completed",
  "cancelled",
]);

export const user = mysqlTable("user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  city: varchar("city", { length: 120 }),
  neighborhood: varchar("neighborhood", { length: 120 }),
  latitude: decimal("latitude", { precision: 10, scale: 7 }),
  longitude: decimal("longitude", { precision: 10, scale: 7 }),
  ratingAverage: decimal("rating_average", { precision: 3, scale: 2 })
    .default("0.00")
    .notNull(),
  ratingCount: int("rating_count").default(0).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = mysqlTable(
  "session",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    expiresAt: timestamp("expires_at", { fsp: 3 }).notNull(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: varchar("ip_address", { length: 255 }),
    userAgent: text("user_agent"),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = mysqlTable(
  "account",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    accountId: varchar("account_id", { length: 255 }).notNull(),
    providerId: varchar("provider_id", { length: 255 }).notNull(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { fsp: 3 }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { fsp: 3 }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = mysqlTable(
  "verification",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    identifier: varchar("identifier", { length: 255 }).notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { fsp: 3 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const category = mysqlTable(
  "category",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    parentId: varchar("parent_id", { length: 36 }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("category_slug_uidx").on(table.slug),
    index("category_parent_idx").on(table.parentId),
  ],
);

export const item = mysqlTable(
  "item",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: varchar("owner_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    details: text("details").notNull(),
    condition: itemConditionEnum.notNull(),
    usageDuration: usageDurationEnum,
    status: itemStatusEnum.default("available").notNull(),
    reservedTradeId: varchar("reserved_trade_id", { length: 36 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("item_owner_idx").on(table.ownerId),
    index("item_status_idx").on(table.status),
    index("item_reserved_trade_idx").on(table.reservedTradeId),
  ],
);

export const itemImage = mysqlTable(
  "item_image",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    itemId: varchar("item_id", { length: 36 })
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    url: varchar("url", { length: 2048 }).notNull(),
    sortOrder: int("sort_order").notNull(),
    isPrimary: boolean("is_primary").default(false).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("item_image_sort_uidx").on(table.itemId, table.sortOrder),
    index("item_image_item_idx").on(table.itemId),
  ],
);

export const itemCategory = mysqlTable(
  "item_category",
  {
    itemId: varchar("item_id", { length: 36 })
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    categoryId: varchar("category_id", { length: 36 })
      .notNull()
      .references(() => category.id, { onDelete: "restrict" }),
  },
  (table) => [
    primaryKey({ columns: [table.itemId, table.categoryId] }),
    index("item_category_category_idx").on(table.categoryId),
  ],
);

export const listing = mysqlTable(
  "listing",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: varchar("owner_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 160 }).notNull(),
    description: text("description").notNull(),
    status: listingStatusEnum.default("open").notNull(),
    wantMode: wantModeEnum.notNull(),
    desiredItemName: varchar("desired_item_name", { length: 160 }),
    desiredDetails: text("desired_details"),
    acceptedOfferId: varchar("accepted_offer_id", { length: 36 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("listing_owner_idx").on(table.ownerId),
    index("listing_status_idx").on(table.status),
    index("listing_want_mode_idx").on(table.wantMode),
  ],
);

export const listingItem = mysqlTable(
  "listing_item",
  {
    listingId: varchar("listing_id", { length: 36 })
      .notNull()
      .references(() => listing.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 36 })
      .notNull()
      .references(() => item.id, { onDelete: "restrict" }),
    sortOrder: int("sort_order").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.listingId, table.itemId] }),
    uniqueIndex("listing_item_sort_uidx").on(table.listingId, table.sortOrder),
    index("listing_item_item_idx").on(table.itemId),
  ],
);

export const listingDesiredCategory = mysqlTable(
  "listing_desired_category",
  {
    listingId: varchar("listing_id", { length: 36 })
      .notNull()
      .references(() => listing.id, { onDelete: "cascade" }),
    categoryId: varchar("category_id", { length: 36 })
      .notNull()
      .references(() => category.id, { onDelete: "restrict" }),
  },
  (table) => [
    primaryKey({ columns: [table.listingId, table.categoryId] }),
    index("listing_desired_category_idx").on(table.categoryId),
  ],
);

export const offer = mysqlTable(
  "offer",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    listingId: varchar("listing_id", { length: 36 })
      .notNull()
      .references(() => listing.id, { onDelete: "cascade" }),
    offererId: varchar("offerer_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    message: text("message"),
    status: offerStatusEnum.default("pending").notNull(),
    expiresAt: timestamp("expires_at", { fsp: 3 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("offer_listing_idx").on(table.listingId),
    index("offer_offerer_idx").on(table.offererId),
    index("offer_status_idx").on(table.status),
    index("offer_listing_offerer_idx").on(table.listingId, table.offererId),
  ],
);

export const offerItem = mysqlTable(
  "offer_item",
  {
    offerId: varchar("offer_id", { length: 36 })
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 36 })
      .notNull()
      .references(() => item.id, { onDelete: "restrict" }),
    sortOrder: int("sort_order").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.offerId, table.itemId] }),
    uniqueIndex("offer_item_sort_uidx").on(table.offerId, table.sortOrder),
    index("offer_item_item_idx").on(table.itemId),
  ],
);

export const trade = mysqlTable(
  "trade",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    listingId: varchar("listing_id", { length: 36 })
      .notNull()
      .references(() => listing.id, { onDelete: "restrict" }),
    offerId: varchar("offer_id", { length: 36 })
      .notNull()
      .references(() => offer.id, { onDelete: "restrict" }),
    listerId: varchar("lister_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    offererId: varchar("offerer_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    status: tradeStatusEnum.default("reserved").notNull(),
    listerConfirmed: boolean("lister_confirmed").default(false).notNull(),
    offererConfirmed: boolean("offerer_confirmed").default(false).notNull(),
    createdAt: createdAt(),
    completedAt: timestamp("completed_at", { fsp: 3 }),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("trade_listing_uidx").on(table.listingId),
    uniqueIndex("trade_offer_uidx").on(table.offerId),
    index("trade_lister_idx").on(table.listerId),
    index("trade_offerer_idx").on(table.offererId),
  ],
);

export const tradeItem = mysqlTable(
  "trade_item",
  {
    tradeId: varchar("trade_id", { length: 36 })
      .notNull()
      .references(() => trade.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 36 })
      .notNull()
      .references(() => item.id, { onDelete: "restrict" }),
    side: mysqlEnum("trade_side", ["listing", "offer"]).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tradeId, table.itemId] }),
    index("trade_item_item_idx").on(table.itemId),
  ],
);

export const review = mysqlTable(
  "review",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    tradeId: varchar("trade_id", { length: 36 })
      .notNull()
      .references(() => trade.id, { onDelete: "cascade" }),
    reviewerId: varchar("reviewer_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    revieweeId: varchar("reviewee_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    score: int("score").notNull(),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("review_trade_reviewer_uidx").on(table.tradeId, table.reviewerId),
    index("review_reviewee_idx").on(table.revieweeId),
  ],
);

export const notification = mysqlTable(
  "notification",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 64 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body").notNull(),
    payload: json("payload"),
    readAt: timestamp("read_at", { fsp: 3 }),
    createdAt: createdAt(),
  },
  (table) => [index("notification_user_idx").on(table.userId, table.createdAt)],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  items: many(item),
  listings: many(listing),
  offers: many(offer),
  notifications: many(notification),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const categoryRelations = relations(category, ({ one, many }) => ({
  parent: one(category, {
    fields: [category.parentId],
    references: [category.id],
  }),
  itemCategories: many(itemCategory),
  listingDesiredCategories: many(listingDesiredCategory),
}));

export const itemRelations = relations(item, ({ one, many }) => ({
  owner: one(user, {
    fields: [item.ownerId],
    references: [user.id],
  }),
  images: many(itemImage),
  itemCategories: many(itemCategory),
  listingItems: many(listingItem),
  offerItems: many(offerItem),
  tradeItems: many(tradeItem),
}));

export const itemImageRelations = relations(itemImage, ({ one }) => ({
  item: one(item, {
    fields: [itemImage.itemId],
    references: [item.id],
  }),
}));

export const itemCategoryRelations = relations(itemCategory, ({ one }) => ({
  item: one(item, {
    fields: [itemCategory.itemId],
    references: [item.id],
  }),
  category: one(category, {
    fields: [itemCategory.categoryId],
    references: [category.id],
  }),
}));

export const listingRelations = relations(listing, ({ one, many }) => ({
  owner: one(user, {
    fields: [listing.ownerId],
    references: [user.id],
  }),
  listingItems: many(listingItem),
  desiredCategories: many(listingDesiredCategory),
  offers: many(offer),
  trade: one(trade, {
    fields: [listing.id],
    references: [trade.listingId],
  }),
}));

export const listingItemRelations = relations(listingItem, ({ one }) => ({
  listing: one(listing, {
    fields: [listingItem.listingId],
    references: [listing.id],
  }),
  item: one(item, {
    fields: [listingItem.itemId],
    references: [item.id],
  }),
}));

export const listingDesiredCategoryRelations = relations(
  listingDesiredCategory,
  ({ one }) => ({
    listing: one(listing, {
      fields: [listingDesiredCategory.listingId],
      references: [listing.id],
    }),
    category: one(category, {
      fields: [listingDesiredCategory.categoryId],
      references: [category.id],
    }),
  }),
);

export const offerRelations = relations(offer, ({ one, many }) => ({
  listing: one(listing, {
    fields: [offer.listingId],
    references: [listing.id],
  }),
  offerer: one(user, {
    fields: [offer.offererId],
    references: [user.id],
  }),
  offerItems: many(offerItem),
  trade: one(trade, {
    fields: [offer.id],
    references: [trade.offerId],
  }),
}));

export const offerItemRelations = relations(offerItem, ({ one }) => ({
  offer: one(offer, {
    fields: [offerItem.offerId],
    references: [offer.id],
  }),
  item: one(item, {
    fields: [offerItem.itemId],
    references: [item.id],
  }),
}));

export const tradeRelations = relations(trade, ({ one, many }) => ({
  listing: one(listing, {
    fields: [trade.listingId],
    references: [listing.id],
  }),
  offer: one(offer, {
    fields: [trade.offerId],
    references: [offer.id],
  }),
  lister: one(user, {
    fields: [trade.listerId],
    references: [user.id],
  }),
  offerer: one(user, {
    fields: [trade.offererId],
    references: [user.id],
  }),
  tradeItems: many(tradeItem),
  reviews: many(review),
}));

export const tradeItemRelations = relations(tradeItem, ({ one }) => ({
  trade: one(trade, {
    fields: [tradeItem.tradeId],
    references: [trade.id],
  }),
  item: one(item, {
    fields: [tradeItem.itemId],
    references: [item.id],
  }),
}));

export const reviewRelations = relations(review, ({ one }) => ({
  trade: one(trade, {
    fields: [review.tradeId],
    references: [trade.id],
  }),
  reviewer: one(user, {
    fields: [review.reviewerId],
    references: [user.id],
  }),
  reviewee: one(user, {
    fields: [review.revieweeId],
    references: [user.id],
  }),
}));

export const notificationRelations = relations(notification, ({ one }) => ({
  user: one(user, {
    fields: [notification.userId],
    references: [user.id],
  }),
}));
