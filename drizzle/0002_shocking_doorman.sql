CREATE INDEX `trade_item_item_idx` ON `trade_item` (`item_id`);--> statement-breakpoint
ALTER TABLE `trade_item` DROP INDEX `trade_item_item_uidx`;--> statement-breakpoint
ALTER TABLE `listing` MODIFY COLUMN `listing_status` enum('open','matched','closed','cancelled','completed','unavailable') NOT NULL DEFAULT 'open';
