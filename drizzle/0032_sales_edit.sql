INSERT IGNORE INTO `permissions` (`name`, `description`) VALUES
	('sales.edit', 'Correct a sale already made: its items, quantities, prices, customer, payment and date');--> statement-breakpoint
-- Correcting a sale changes money: for whoever checks the money (managers and owners), not every cashier.
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id` AND held.`name` = 'transactions.verify'
	JOIN `permissions` p ON p.`name` = 'sales.edit';--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id` AND held.`name` = 'transactions.verify'
	JOIN `permissions` p ON p.`name` = 'sales.edit';
