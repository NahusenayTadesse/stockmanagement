ALTER TABLE `stock_document` ADD `for_sale_id` int;--> statement-breakpoint
ALTER TABLE `stock_document` ADD `checked_at` datetime;--> statement-breakpoint
ALTER TABLE `stock_document` ADD `checked_by` varchar(255);--> statement-breakpoint
ALTER TABLE `stock_document` ADD CONSTRAINT `stock_document_for_sale_id_stock_document_id_fk` FOREIGN KEY (`for_sale_id`) REFERENCES `stock_document`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_document` ADD CONSTRAINT `stock_document_checked_by_user_id_fk` FOREIGN KEY (`checked_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;