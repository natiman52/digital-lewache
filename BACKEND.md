# Digital Lewache backend

This document describes the exchange-domain schema, validation rules, and API workflows. Listings and offers inherit location and trust rating from the posting user; they do not store a separate address.

## Data model

### Relationships

| From | To | Type | Notes |
| --- | --- | --- | --- |
| `user` | `item` | 1-to-many | A user owns many items |
| `user` | `listing` | 1-to-many | A user owns many exchange posts |
| `user` | `offer` | 1-to-many | A user can submit many offers |
| `item` | `item_image` | 1-to-many | 1–8 images, ordered, one primary |
| `item` | `category` | many-to-many | Through `item_category` |
| `listing` | `item` | many-to-many | Through `listing_item` (bundle) |
| `listing` | `category` | many-to-many | Desired categories through `listing_desired_category` |
| `listing` | `offer` | 1-to-many | Offers are submitted on a listing |
| `offer` | `item` | many-to-many | Through `offer_item` (bundle) |
| `listing` + `offer` | `trade` | 1-to-1 | Created only when an offer is accepted |
| `trade` | `item` | many-to-many | Through `trade_item`; the same item may appear in more than one reserved trade until one of those trades completes |
| `trade` | `review` | 1-to-many | Each participant may rate the other once |
| `user` | `notification` | 1-to-many | Offer, match, and completion events |

Items are first-class records. A listing or offer never copies item fields; it points at item IDs. The same item can be reused across two or more open listings and/or pending offers until a trade that contains it is completed. Item payloads include `isVariable` and `tags: ["Variable"]` when the item is active in more than one listing/offer or is involved in a reserved trade.

### Tables

**`user`** (extends better-auth)

- Location lives here: `city`, `neighborhood`, `latitude`, `longitude`
- Trust rating lives here: `rating_average` (0–5), `rating_count`
- Listings and offers join this row at read time, so a location update is visible immediately

**`category`**

- `id`, `name`, unique `slug`, optional `parent_id`

**`item`**

- `owner_id`, `name`, `details`
- `condition`: `new` \| `like_new` \| `used_good` \| `used_fair`
- optional `usage_duration`: `under_6_months` \| `6_months` \| `1_year` \| `2_plus_years`
- `status`: `available` \| `reserved` \| `traded` \| `archived`
- `reserved_trade_id` set while a trade is reserved

**`item_image`**

- `item_id`, `url`, `sort_order`, `is_primary`
- Unique `(item_id, sort_order)`

**`item_category`**

- Composite primary key `(item_id, category_id)`

**`listing`**

- `owner_id`, `title`, `description`
- `status`: `open` \| `matched` \| `closed` \| `cancelled` \| `completed` \| `unavailable`
- `want_mode`: `specific_item` \| `categories` \| `open_to_offers`
- optional `desired_item_name`, `desired_details`
- `accepted_offer_id` set when matched

**`listing_item`**

- Composite primary key `(listing_id, item_id)` plus unique bundle order

**`offer`**

- `listing_id`, `offerer_id`, optional `message`
- `status`: `pending` → `accepted` \| `declined` \| `withdrawn` \| `expired`, then `completed` after handoff
- `expires_at` (14 days)

**`trade`**

- Unique `listing_id` and unique `offer_id` so a listing can match only once
- `lister_confirmed` / `offerer_confirmed` for handoff
- `status`: `reserved` \| `completed` \| `cancelled`

**`review`**

- Unique `(trade_id, reviewer_id)`, `score` 1–5
- After insert, the reviewee's `rating_average` and `rating_count` are recomputed

### Inherited fields on reads

`GET /api/listings/:id` and offer payloads include:

- `location` from the owner/offerer (`city`, `neighborhood`, coordinates)
- `rating.average` and `rating.count` from completed-exchange reviews

## Validation and edge cases

### Items

- Name 2–160 characters; details 8–5000 characters
- At least one category, at most 8, no duplicates
- Condition required; usage duration optional
- **1–8 images**. Creating or replacing with 0 or 9+ images fails with `IMAGE_MIN` / `IMAGE_LIMIT`
- `POST /api/items/:id/images` rejects a 9th image
- `DELETE` of the last remaining image is rejected
- Exactly one primary thumbnail; if none is marked, the first image becomes primary
- Image order is rewritten as `0..n-1` on reorder
- Image URLs must be `http(s)` or a site-relative path

### Listings and bundles

- At least 1 item, at most 10
- Items may be created inline (`items`) and/or reused (`existingItemIds`)
- Every bundled item must belong to the actor, not be `traded` or `archived`, and still satisfy image/category rules
- The same item may sit on multiple open listings and offers until a containing trade is completed
- `want.mode = specific_item` requires `desiredItemName`
- `want.mode = categories` requires at least one preferred category
- `want.mode = open_to_offers` needs no extra want fields
- The poster must have a city set; the listing does not store its own address

### Offers

- Authentication required
- **Self-offers are blocked** (`SELF_OFFER`)
- Listing must be `open`
- One pending offer per user per listing
- Offer items follow the same item rules as listings
- Optional message, max 2000 characters
- Offers expire after 14 days; stale pending offers are marked `expired` on later reads and writes

### Accept / decline atomicity

Accepting an offer runs in one MySQL transaction:

1. Lock the listing, then the offer, then every involved item (`SELECT … FOR UPDATE`, items locked in ID order)
2. Reject if the listing is no longer `open`, the offer is not `pending`, or any item is already `traded`
3. Insert the trade, mark the listing `matched`, mark the offer `accepted`
4. Decline every other pending offer on that same listing and notify those offerers

Accepting a trade does not lock the item out of other listings or offers. Other listings stay open and keep the `Variable` tag.

When both parties confirm handoff and the trade becomes `completed`:

1. Every item in that trade becomes `traded` and cannot be added to new listings or offers
2. Other open or matched listings that contain those items become `unavailable`
3. Pending offers that contain those items are declined
4. Other reserved trades that contain those items are cancelled and cannot complete

A second concurrent accept on the same listing waits on the listing lock and then fails because the listing is already `matched`. Unique `trade.listing_id` remains the last line of defense against matching the same listing twice.

### Location updates

- `PATCH /api/me/location` updates the user row only
- Open listings immediately show the new city/neighborhood because they join `user`
- Location cannot be cleared while the user still has open listings

### Ratings

- Ratings are allowed only after both parties confirm handoff and the trade is `completed`
- Each participant may review the other once
- Listing and offer reads always expose the current derived rating, not a snapshot stored on the listing

## API

Authenticated routes use the better-auth session cookie.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/categories` | List categories |
| `GET` | `/api/me` | Current user, location, rating |
| `PATCH` | `/api/me/location` | Set city / neighborhood / coordinates |
| `POST` | `/api/items` | Create a reusable item |
| `GET` | `/api/items` | List the current user's items |
| `GET` | `/api/items/:id` | Item detail with inherited location and owner rating |
| `PATCH` | `/api/items/:id` | Update an available item |
| `POST` | `/api/items/:id/images` | Add an image (fails at 8) |
| `PATCH` | `/api/items/:id/images` | Reorder images and set the primary thumbnail |
| `DELETE` | `/api/items/:id/images/:imageId` | Remove an image (fails if it would drop below 1) |
| `GET` | `/api/listings` | Filter open listings |
| `POST` | `/api/listings` | Create a bundled exchange post |
| `GET` | `/api/listings/:id` | Listing detail |
| `POST` | `/api/listings/:id/cancel` | Owner cancels an open listing |
| `GET` | `/api/listings/:id/offers` | Owner sees all offers; others see only their own |
| `POST` | `/api/listings/:id/offers` | Submit an offer |
| `GET` | `/api/offers/:id` | Offer detail for owner or offerer |
| `POST` | `/api/offers/:id/accept` | Owner accepts atomically |
| `POST` | `/api/offers/:id/decline` | Owner declines |
| `POST` | `/api/offers/:id/withdraw` | Offerer withdraws a pending offer |
| `GET` | `/api/trades/:id` | Reserved or completed trade |
| `POST` | `/api/trades/:id/complete` | Confirm handoff; completes when both sides confirm |
| `POST` | `/api/trades/:id/reviews` | Rate the other participant |
| `GET` | `/api/notifications` | In-app notices for declines, matches, and completions |

### Create a listing

```json
{
  "title": "iPhone 13 + AirPods",
  "description": "Both work well. Looking for a laptop for school.",
  "want": {
    "mode": "specific_item",
    "desiredItemName": "Laptop",
    "desiredDetails": "At least 16GB RAM",
    "categoryIds": []
  },
  "items": [
    {
      "name": "iPhone 13",
      "details": "128GB, minor scratch on the back.",
      "condition": "used_good",
      "usageDuration": "2_plus_years",
      "categoryIds": ["<phones-id>", "<apple-id>"],
      "images": [
        { "url": "https://example.com/iphone-front.jpg", "isPrimary": true },
        { "url": "https://example.com/iphone-back.jpg" }
      ]
    }
  ]
}
```

Reuse items already posted by the same user with `"existingItemIds": ["<item-id>"]`.

### Filter listings

`GET /api/listings?q=iphone&categoryId=...&city=Addis%20Ababa&neighborhood=Bole&condition=used_good&usageDuration=1_year&wantMode=open_to_offers&minRating=4&page=1&limit=20`

Location filters match the listing owner's current city and neighborhood.

### Submit an offer

```json
{
  "message": "Would you take this laptop plus a mouse?",
  "existingItemIds": ["<already-posted-laptop-id>"],
  "items": [
    {
      "name": "Wireless mouse",
      "details": "Logitech, used for 6 months.",
      "condition": "used_good",
      "usageDuration": "6_months",
      "categoryIds": ["<electronics-id>"],
      "images": ["https://example.com/mouse.jpg"]
    }
  ]
}
```

### Accept response

`POST /api/offers/:id/accept` returns the accepted offer and `tradeId`. The listing status becomes `matched`. Other pending offers on that listing become `declined`.

Errors use `{ "error": { "code", "message", "details" } }` with codes such as `IMAGE_LIMIT`, `SELF_OFFER`, `ITEM_UNAVAILABLE`, `LISTING_NOT_OPEN`, and `LOCATION_REQUIRED`.

## Tests

Run the model and API suite with the database and app server up:

```bash
npm test
```
