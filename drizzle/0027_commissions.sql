CREATE TABLE `commission_entry` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`sales_person_id` int NOT NULL,
	`kind` enum('sale','return','bonus','adjustment') NOT NULL,
	`document_id` int,
	`document_line_id` int,
	`item_id` int,
	`rule_id` int,
	`basis` enum('sale','profit','fixed','none'),
	`rate` decimal(14,4),
	`sales` decimal(14,2) NOT NULL DEFAULT 0,
	`cost` decimal(14,2) NOT NULL DEFAULT 0,
	`quantity` decimal(18,4),
	`amount` decimal(14,2) NOT NULL,
	`earned_on` date NOT NULL,
	`month` varchar(7),
	`share` decimal(5,2) NOT NULL DEFAULT 100,
	`note` varchar(255),
	`payout_id` int,
	`created_by` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `commission_entry_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `commission_rule` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`sales_person_id` int,
	`item_id` int,
	`category_id` int,
	`basis` enum('sale','profit','fixed','none') NOT NULL,
	`rate` decimal(14,4) NOT NULL DEFAULT 0,
	`valid_from` date,
	`valid_to` date,
	`note` varchar(255),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_by` varchar(255),
	`updated_by` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP(3) on update CURRENT_TIMESTAMP(3),
	`deleted_at` datetime,
	`deleted_by` varchar(255),
	CONSTRAINT `commission_rule_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `commission_tier` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`sales_person_id` int,
	`threshold` decimal(14,2) NOT NULL,
	`bonus_percent` decimal(7,4),
	`bonus_amount` decimal(14,2),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_by` varchar(255),
	`updated_by` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP(3) on update CURRENT_TIMESTAMP(3),
	`deleted_at` datetime,
	`deleted_by` varchar(255),
	CONSTRAINT `commission_tier_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `promo_code` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`code` varchar(40) NOT NULL,
	`sales_person_id` int,
	`discount_percent` decimal(5,2),
	`valid_from` date,
	`valid_to` date,
	`max_uses` int,
	`note` varchar(255),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_by` varchar(255),
	`updated_by` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP(3) on update CURRENT_TIMESTAMP(3),
	`deleted_at` datetime,
	`deleted_by` varchar(255),
	CONSTRAINT `promo_code_id` PRIMARY KEY(`id`),
	CONSTRAINT `promo_code_org_code_idx` UNIQUE(`org_id`,`code`)
);
--> statement-breakpoint
CREATE TABLE `sale_share` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`document_id` int NOT NULL,
	`sales_person_id` int NOT NULL,
	`share` decimal(5,2) NOT NULL,
	CONSTRAINT `sale_share_id` PRIMARY KEY(`id`),
	CONSTRAINT `sale_share_doc_person_idx` UNIQUE(`document_id`,`sales_person_id`)
);
--> statement-breakpoint
CREATE TABLE `sales_person` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`phone` varchar(40),
	`user_id` varchar(255),
	`monthly_target` decimal(14,2),
	`tin` varchar(20),
	`note` varchar(255),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_by` varchar(255),
	`updated_by` varchar(255),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP(3) on update CURRENT_TIMESTAMP(3),
	`deleted_at` datetime,
	`deleted_by` varchar(255),
	CONSTRAINT `sales_person_id` PRIMARY KEY(`id`),
	CONSTRAINT `sales_person_org_user_idx` UNIQUE(`org_id`,`user_id`)
);
--> statement-breakpoint
ALTER TABLE `transactions` MODIFY COLUMN `purpose` enum('purchase','sale','expense','other_income','other','transfer','tax','reimbursement','commission') NOT NULL DEFAULT 'other';--> statement-breakpoint
ALTER TABLE `organization` ADD `commission_settings` longtext;--> statement-breakpoint
ALTER TABLE `transactions` ADD `sales_person_id` int;--> statement-breakpoint
ALTER TABLE `stock_document` ADD `sales_person_id` int;--> statement-breakpoint
ALTER TABLE `stock_document` ADD `promo_code_id` int;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_document_id_stock_document_id_fk` FOREIGN KEY (`document_id`) REFERENCES `stock_document`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_document_line_id_stock_document_line_id_fk` FOREIGN KEY (`document_line_id`) REFERENCES `stock_document_line`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_rule_id_commission_rule_id_fk` FOREIGN KEY (`rule_id`) REFERENCES `commission_rule`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_payout_id_transactions_id_fk` FOREIGN KEY (`payout_id`) REFERENCES `transactions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_entry` ADD CONSTRAINT `commission_entry_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_category_id_category_id_fk` FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_updated_by_user_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_rule` ADD CONSTRAINT `commission_rule_deleted_by_user_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_tier` ADD CONSTRAINT `commission_tier_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_tier` ADD CONSTRAINT `commission_tier_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_tier` ADD CONSTRAINT `commission_tier_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_tier` ADD CONSTRAINT `commission_tier_updated_by_user_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commission_tier` ADD CONSTRAINT `commission_tier_deleted_by_user_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `promo_code` ADD CONSTRAINT `promo_code_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `promo_code` ADD CONSTRAINT `promo_code_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `promo_code` ADD CONSTRAINT `promo_code_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `promo_code` ADD CONSTRAINT `promo_code_updated_by_user_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `promo_code` ADD CONSTRAINT `promo_code_deleted_by_user_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_share` ADD CONSTRAINT `sale_share_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_share` ADD CONSTRAINT `sale_share_document_id_stock_document_id_fk` FOREIGN KEY (`document_id`) REFERENCES `stock_document`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_share` ADD CONSTRAINT `sale_share_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_created_by_user_id_fk` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_updated_by_user_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_deleted_by_user_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `commission_entry_person_idx` ON `commission_entry` (`org_id`,`sales_person_id`,`earned_on`);--> statement-breakpoint
CREATE INDEX `commission_entry_document_idx` ON `commission_entry` (`document_id`);--> statement-breakpoint
CREATE INDEX `commission_entry_payout_idx` ON `commission_entry` (`payout_id`);--> statement-breakpoint
CREATE INDEX `commission_rule_org_idx` ON `commission_rule` (`org_id`);--> statement-breakpoint
CREATE INDEX `commission_tier_org_idx` ON `commission_tier` (`org_id`);--> statement-breakpoint
CREATE INDEX `sales_person_org_idx` ON `sales_person` (`org_id`);--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_document` ADD CONSTRAINT `stock_document_sales_person_id_sales_person_id_fk` FOREIGN KEY (`sales_person_id`) REFERENCES `sales_person`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_document` ADD CONSTRAINT `stock_document_promo_code_id_promo_code_id_fk` FOREIGN KEY (`promo_code_id`) REFERENCES `promo_code`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `stock_document_sales_person_idx` ON `stock_document` (`org_id`,`sales_person_id`);--> statement-breakpoint
INSERT IGNORE INTO `permissions` (`name`, `description`) VALUES
	('commissions.view', 'See sales people, promo codes, commission rules and what each person earned'),
	('commissions.manage', 'Add sales people and promo codes, set commission rates, and change who gets the credit for a sale'),
	('commissions.pay', 'Pay sales people their commission, and correct what they earned');--> statement-breakpoint
-- Whoever may read the profit report (managers) runs commission too.
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id` AND held.`name` = 'profit.view'
	JOIN `permissions` p ON p.`name` IN ('commissions.view', 'commissions.manage', 'commissions.pay');--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id` AND held.`name` = 'profit.view'
	JOIN `permissions` p ON p.`name` IN ('commissions.view', 'commissions.manage', 'commissions.pay');
