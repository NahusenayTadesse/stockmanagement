ALTER TABLE `sales_person` ADD `customer_id` int;--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_org_customer_idx` UNIQUE(`org_id`,`customer_id`);--> statement-breakpoint
ALTER TABLE `sales_person` ADD CONSTRAINT `sales_person_customer_id_customer_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON DELETE set null ON UPDATE no action;