ALTER TABLE `organization` ADD `features` longtext;--> statement-breakpoint
ALTER TABLE `organization` ADD `setup_answers` longtext;--> statement-breakpoint
ALTER TABLE `organization` ADD `features_chosen_at` datetime;--> statement-breakpoint
-- A business that did not sell (an internal store) keeps that as the Selling feature turned off,
-- which turns off everything built on it: customers, credit, the till, proformas.
UPDATE `organization` SET `features` = '{"sales":false}' WHERE `sells_to_customers` = 0;--> statement-breakpoint
-- Every business that exists already has chosen: everything on, as it had. Only a business
-- registered from now on is asked the setup questions.
UPDATE `organization` SET `features_chosen_at` = `created_at`;--> statement-breakpoint
INSERT IGNORE INTO `permissions` (`name`, `description`) VALUES
	('sales.record', 'Record a sale: what was sold, to whom, and how it was paid, without the till'),
	('features.manage', 'Choose which features the business uses (Settings → Features), and take the setup questions again');--> statement-breakpoint
-- Whoever sells at the till may record a sale without it.
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
	SELECT rp.`role_id`, p.`id` FROM `role_permissions` rp
	JOIN `permissions` held ON held.`id` = rp.`permission_id` AND held.`name` = 'pos.use'
	JOIN `permissions` p ON p.`name` = 'sales.record';--> statement-breakpoint
INSERT IGNORE INTO `special_permissions` (`user_id`, `permission_id`)
	SELECT sp.`user_id`, p.`id` FROM `special_permissions` sp
	JOIN `permissions` held ON held.`id` = sp.`permission_id` AND held.`name` = 'pos.use'
	JOIN `permissions` p ON p.`name` = 'sales.record';
