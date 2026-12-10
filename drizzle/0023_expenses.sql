CREATE TABLE `expense_category` (
	`id` int AUTO_INCREMENT NOT NULL,
	`org_id` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`name_am` varchar(100),
	`status` boolean NOT NULL DEFAULT true,
	`deleted_at` datetime,
	`deleted_by` varchar(255),
	CONSTRAINT `expense_category_id` PRIMARY KEY(`id`),
	CONSTRAINT `expense_category_org_name_idx` UNIQUE(`org_id`,`name`)
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `expense_category_id` int;--> statement-breakpoint
ALTER TABLE `expense_category` ADD CONSTRAINT `expense_category_org_id_organization_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expense_category` ADD CONSTRAINT `expense_category_deleted_by_user_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_expense_category_id_expense_category_id_fk` FOREIGN KEY (`expense_category_id`) REFERENCES `expense_category`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `transactions_expense_category_idx` ON `transactions` (`expense_category_id`);--> statement-breakpoint
-- Every business that exists already starts with the same categories a new one gets
-- (DEFAULT_EXPENSE_CATEGORIES in src/lib/server/seedPermissions.ts).
INSERT IGNORE INTO `expense_category` (`org_id`, `name`, `name_am`)
	SELECT o.`id`, c.`name`, c.`name_am` FROM `organization` o
	CROSS JOIN (
		SELECT 'Rent' AS `name`, 'ኪራይ' AS `name_am`
		UNION ALL SELECT 'Salaries', 'ደመወዝ'
		UNION ALL SELECT 'Transport', 'ትራንስፖርት'
		UNION ALL SELECT 'Electricity & water', 'መብራትና ውሃ'
		UNION ALL SELECT 'Phone & internet', 'ስልክና ኢንተርኔት'
		UNION ALL SELECT 'Repairs', 'ጥገና'
		UNION ALL SELECT 'Licences & fees', 'ፈቃድና ክፍያዎች'
		UNION ALL SELECT 'Advertising', 'ማስታወቂያ'
		UNION ALL SELECT 'Tea & food', 'ሻይና ምግብ'
		UNION ALL SELECT 'Other', 'ሌላ'
	) c;--> statement-breakpoint
INSERT IGNORE INTO `permissions` (`name`, `description`) VALUES
	('expenses.view', 'See the expenses: rent, salaries, transport and the other running costs'),
	('expenses.manage', 'Record expenses, correct and void them, and keep the expense categories'),
	('profit.view', 'See the profit report: what sales earned after the cost of the goods and the expenses');--> statement-breakpoint
-- Whoever reads or records the money book reads and records expenses.
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id`
		AND held.`name` IN ('transactions.view', 'transactions.manage')
	JOIN `permissions` p ON p.`name` = 'expenses.view';--> statement-breakpoint
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id` AND held.`name` = 'transactions.manage'
	JOIN `permissions` p ON p.`name` = 'expenses.manage';--> statement-breakpoint
-- Profit shows what the goods cost: for whoever checks the money (managers), not every cashier.
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id` AND held.`name` = 'transactions.verify'
	JOIN `permissions` p ON p.`name` = 'profit.view';--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id`
		AND held.`name` IN ('transactions.view', 'transactions.manage')
	JOIN `permissions` p ON p.`name` = 'expenses.view';--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id` AND held.`name` = 'transactions.manage'
	JOIN `permissions` p ON p.`name` = 'expenses.manage';--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id` AND held.`name` = 'transactions.verify'
	JOIN `permissions` p ON p.`name` = 'profit.view';
