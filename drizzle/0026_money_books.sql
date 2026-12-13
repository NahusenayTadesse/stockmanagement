CREATE TABLE `notification` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`user_id` varchar(255) NOT NULL,
	`kind` varchar(40) NOT NULL,
	`params` longtext,
	`href` varchar(255),
	`read_at` datetime,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `transactions` MODIFY COLUMN `purpose` enum('purchase','sale','expense','other_income','other','transfer','tax','reimbursement') NOT NULL DEFAULT 'other';--> statement-breakpoint
ALTER TABLE `organization` ADD `books_closed_until` date;--> statement-breakpoint
ALTER TABLE `payment_method` ADD `opening_balance` decimal(14,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payment_method` ADD `opening_date` date;--> statement-breakpoint
ALTER TABLE `transactions` ADD `transfer_id` int;--> statement-breakpoint
ALTER TABLE `transactions` ADD `tax_kind` enum('withholding','vat','tot','other');--> statement-breakpoint
ALTER TABLE `transactions` ADD `tax_month` varchar(7);--> statement-breakpoint
ALTER TABLE `transactions` ADD `remittance_id` int;--> statement-breakpoint
ALTER TABLE `transactions` ADD `paid_by_user_id` varchar(255);--> statement-breakpoint
ALTER TABLE `transactions` ADD `reimbursement_id` int;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `notification_user_idx` ON `notification` (`user_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `notification_org_idx` ON `notification` (`org_id`);--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_transfer_id_transactions_id_fk` FOREIGN KEY (`transfer_id`) REFERENCES `transactions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_remittance_id_transactions_id_fk` FOREIGN KEY (`remittance_id`) REFERENCES `transactions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_paid_by_user_id_user_id_fk` FOREIGN KEY (`paid_by_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_reimbursement_id_transactions_id_fk` FOREIGN KEY (`reimbursement_id`) REFERENCES `transactions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `transactions_paid_by_idx` ON `transactions` (`org_id`,`paid_by_user_id`);