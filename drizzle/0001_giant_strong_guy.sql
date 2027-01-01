CREATE TABLE `category` (
	`id` varchar(36) NOT NULL,
	`name` varchar(80) NOT NULL,
	`slug` varchar(80) NOT NULL,
	`parent_id` varchar(36),
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `category_id` PRIMARY KEY(`id`),
	CONSTRAINT `category_slug_uidx` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `item` (
	`id` varchar(36) NOT NULL,
	`owner_id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`details` text NOT NULL,
	`item_condition` enum('new','like_new','used_good','used_fair') NOT NULL,
	`usage_duration` enum('under_6_months','6_months','1_year','2_plus_years'),
	`item_status` enum('available','reserved','traded','archived') NOT NULL DEFAULT 'available',
	`reserved_trade_id` varchar(36),
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `item_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `item_category` (
	`item_id` varchar(36) NOT NULL,
	`category_id` varchar(36) NOT NULL,
	CONSTRAINT `item_category_item_id_category_id_pk` PRIMARY KEY(`item_id`,`category_id`)
);
--> statement-breakpoint
CREATE TABLE `item_image` (
	`id` varchar(36) NOT NULL,
	`item_id` varchar(36) NOT NULL,
	`url` varchar(2048) NOT NULL,
	`sort_order` int NOT NULL,
	`is_primary` boolean NOT NULL DEFAULT false,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `item_image_id` PRIMARY KEY(`id`),
	CONSTRAINT `item_image_sort_uidx` UNIQUE(`item_id`,`sort_order`)
);
--> statement-breakpoint
CREATE TABLE `listing` (
	`id` varchar(36) NOT NULL,
	`owner_id` varchar(36) NOT NULL,
	`title` varchar(160) NOT NULL,
	`description` text NOT NULL,
	`listing_status` enum('open','matched','closed','cancelled','completed') NOT NULL DEFAULT 'open',
	`want_mode` enum('specific_item','categories','open_to_offers') NOT NULL,
	`desired_item_name` varchar(160),
	`desired_details` text,
	`accepted_offer_id` varchar(36),
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `listing_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `listing_desired_category` (
	`listing_id` varchar(36) NOT NULL,
	`category_id` varchar(36) NOT NULL,
	CONSTRAINT `listing_desired_category_listing_id_category_id_pk` PRIMARY KEY(`listing_id`,`category_id`)
);
--> statement-breakpoint
CREATE TABLE `listing_item` (
	`listing_id` varchar(36) NOT NULL,
	`item_id` varchar(36) NOT NULL,
	`sort_order` int NOT NULL,
	CONSTRAINT `listing_item_listing_id_item_id_pk` PRIMARY KEY(`listing_id`,`item_id`),
	CONSTRAINT `listing_item_sort_uidx` UNIQUE(`listing_id`,`sort_order`)
);
--> statement-breakpoint
CREATE TABLE `notification` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`type` varchar(64) NOT NULL,
	`title` varchar(160) NOT NULL,
	`body` text NOT NULL,
	`payload` json,
	`read_at` timestamp(3),
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `offer` (
	`id` varchar(36) NOT NULL,
	`listing_id` varchar(36) NOT NULL,
	`offerer_id` varchar(36) NOT NULL,
	`message` text,
	`offer_status` enum('pending','accepted','declined','withdrawn','expired','completed') NOT NULL DEFAULT 'pending',
	`expires_at` timestamp(3) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `offer_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `offer_item` (
	`offer_id` varchar(36) NOT NULL,
	`item_id` varchar(36) NOT NULL,
	`sort_order` int NOT NULL,
	CONSTRAINT `offer_item_offer_id_item_id_pk` PRIMARY KEY(`offer_id`,`item_id`),
	CONSTRAINT `offer_item_sort_uidx` UNIQUE(`offer_id`,`sort_order`)
);
--> statement-breakpoint
CREATE TABLE `review` (
	`id` varchar(36) NOT NULL,
	`trade_id` varchar(36) NOT NULL,
	`reviewer_id` varchar(36) NOT NULL,
	`reviewee_id` varchar(36) NOT NULL,
	`score` int NOT NULL,
	`comment` text,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `review_id` PRIMARY KEY(`id`),
	CONSTRAINT `review_trade_reviewer_uidx` UNIQUE(`trade_id`,`reviewer_id`)
);
--> statement-breakpoint
CREATE TABLE `trade` (
	`id` varchar(36) NOT NULL,
	`listing_id` varchar(36) NOT NULL,
	`offer_id` varchar(36) NOT NULL,
	`lister_id` varchar(36) NOT NULL,
	`offerer_id` varchar(36) NOT NULL,
	`trade_status` enum('reserved','completed','cancelled') NOT NULL DEFAULT 'reserved',
	`lister_confirmed` boolean NOT NULL DEFAULT false,
	`offerer_confirmed` boolean NOT NULL DEFAULT false,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`completed_at` timestamp(3),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `trade_id` PRIMARY KEY(`id`),
	CONSTRAINT `trade_listing_uidx` UNIQUE(`listing_id`),
	CONSTRAINT `trade_offer_uidx` UNIQUE(`offer_id`)
);
--> statement-breakpoint
CREATE TABLE `trade_item` (
	`trade_id` varchar(36) NOT NULL,
	`item_id` varchar(36) NOT NULL,
	`trade_side` enum('listing','offer') NOT NULL,
	CONSTRAINT `trade_item_trade_id_item_id_pk` PRIMARY KEY(`trade_id`,`item_id`),
	CONSTRAINT `trade_item_item_uidx` UNIQUE(`item_id`)
);
--> statement-breakpoint
ALTER TABLE `user` ADD `city` varchar(120);--> statement-breakpoint
ALTER TABLE `user` ADD `neighborhood` varchar(120);--> statement-breakpoint
ALTER TABLE `user` ADD `latitude` decimal(10,7);--> statement-breakpoint
ALTER TABLE `user` ADD `longitude` decimal(10,7);--> statement-breakpoint
ALTER TABLE `user` ADD `rating_average` decimal(3,2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `rating_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `item` ADD CONSTRAINT `item_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `item_category` ADD CONSTRAINT `item_category_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `item_category` ADD CONSTRAINT `item_category_category_id_category_id_fk` FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `item_image` ADD CONSTRAINT `item_image_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `listing` ADD CONSTRAINT `listing_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `listing_desired_category` ADD CONSTRAINT `listing_desired_category_listing_id_listing_id_fk` FOREIGN KEY (`listing_id`) REFERENCES `listing`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `listing_desired_category` ADD CONSTRAINT `listing_desired_category_category_id_category_id_fk` FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `listing_item` ADD CONSTRAINT `listing_item_listing_id_listing_id_fk` FOREIGN KEY (`listing_id`) REFERENCES `listing`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `listing_item` ADD CONSTRAINT `listing_item_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer` ADD CONSTRAINT `offer_listing_id_listing_id_fk` FOREIGN KEY (`listing_id`) REFERENCES `listing`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer` ADD CONSTRAINT `offer_offerer_id_user_id_fk` FOREIGN KEY (`offerer_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer_item` ADD CONSTRAINT `offer_item_offer_id_offer_id_fk` FOREIGN KEY (`offer_id`) REFERENCES `offer`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer_item` ADD CONSTRAINT `offer_item_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review` ADD CONSTRAINT `review_trade_id_trade_id_fk` FOREIGN KEY (`trade_id`) REFERENCES `trade`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review` ADD CONSTRAINT `review_reviewer_id_user_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review` ADD CONSTRAINT `review_reviewee_id_user_id_fk` FOREIGN KEY (`reviewee_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade` ADD CONSTRAINT `trade_listing_id_listing_id_fk` FOREIGN KEY (`listing_id`) REFERENCES `listing`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade` ADD CONSTRAINT `trade_offer_id_offer_id_fk` FOREIGN KEY (`offer_id`) REFERENCES `offer`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade` ADD CONSTRAINT `trade_lister_id_user_id_fk` FOREIGN KEY (`lister_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade` ADD CONSTRAINT `trade_offerer_id_user_id_fk` FOREIGN KEY (`offerer_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade_item` ADD CONSTRAINT `trade_item_trade_id_trade_id_fk` FOREIGN KEY (`trade_id`) REFERENCES `trade`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `trade_item` ADD CONSTRAINT `trade_item_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `category_parent_idx` ON `category` (`parent_id`);--> statement-breakpoint
CREATE INDEX `item_owner_idx` ON `item` (`owner_id`);--> statement-breakpoint
CREATE INDEX `item_status_idx` ON `item` (`item_status`);--> statement-breakpoint
CREATE INDEX `item_reserved_trade_idx` ON `item` (`reserved_trade_id`);--> statement-breakpoint
CREATE INDEX `item_category_category_idx` ON `item_category` (`category_id`);--> statement-breakpoint
CREATE INDEX `item_image_item_idx` ON `item_image` (`item_id`);--> statement-breakpoint
CREATE INDEX `listing_owner_idx` ON `listing` (`owner_id`);--> statement-breakpoint
CREATE INDEX `listing_status_idx` ON `listing` (`listing_status`);--> statement-breakpoint
CREATE INDEX `listing_want_mode_idx` ON `listing` (`want_mode`);--> statement-breakpoint
CREATE INDEX `listing_desired_category_idx` ON `listing_desired_category` (`category_id`);--> statement-breakpoint
CREATE INDEX `listing_item_item_idx` ON `listing_item` (`item_id`);--> statement-breakpoint
CREATE INDEX `notification_user_idx` ON `notification` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `offer_listing_idx` ON `offer` (`listing_id`);--> statement-breakpoint
CREATE INDEX `offer_offerer_idx` ON `offer` (`offerer_id`);--> statement-breakpoint
CREATE INDEX `offer_status_idx` ON `offer` (`offer_status`);--> statement-breakpoint
CREATE INDEX `offer_listing_offerer_idx` ON `offer` (`listing_id`,`offerer_id`);--> statement-breakpoint
CREATE INDEX `offer_item_item_idx` ON `offer_item` (`item_id`);--> statement-breakpoint
CREATE INDEX `review_reviewee_idx` ON `review` (`reviewee_id`);--> statement-breakpoint
CREATE INDEX `trade_lister_idx` ON `trade` (`lister_id`);--> statement-breakpoint
CREATE INDEX `trade_offerer_idx` ON `trade` (`offerer_id`);