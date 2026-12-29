ALTER TABLE `payment_method` ADD `account_holder` varchar(100);--> statement-breakpoint
ALTER TABLE `payment_method` ADD `sort_order` int DEFAULT 0 NOT NULL;