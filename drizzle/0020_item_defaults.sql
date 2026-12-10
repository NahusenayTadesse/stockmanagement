ALTER TABLE `organization` ADD `item_defaults` longtext;--> statement-breakpoint
-- "Sets and recipes" was part of "Variants and sets": a business that turned that off keeps sets
-- off too. (MariaDB reads a JSON false as 'false' or '0', depending on the version.)
UPDATE `organization` SET `features` = JSON_MERGE_PATCH(`features`, '{"kits":false}')
	WHERE `features` IS NOT NULL AND JSON_VALUE(`features`, '$.variants') IN ('false', '0');
