ALTER TABLE `transaction_attachment` ADD `file_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `transactions` ADD `rejected_by` varchar(255);--> statement-breakpoint
ALTER TABLE `transactions` ADD `rejected_at` datetime;--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_rejected_by_user_id_fk` FOREIGN KEY (`rejected_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `transaction_attachment_hash_idx` ON `transaction_attachment` (`org_id`,`file_hash`);--> statement-breakpoint
UPDATE `permissions` SET `description` = 'Check receipts: mark a payment verified after comparing its screenshot with the bank or Telebirr statement, or reject one whose money never arrived'
	WHERE `name` = 'transactions.verify';
