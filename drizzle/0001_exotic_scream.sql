CREATE TABLE `arena_operator_health` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_seen` integer NOT NULL,
	`ready` integer NOT NULL,
	`reason` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `arena_requests` (
	`owner_market` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`player` text NOT NULL,
	`market` text NOT NULL,
	`amount` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`status` text NOT NULL,
	`round_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `arena_requests_id_unique` ON `arena_requests` (`id`);