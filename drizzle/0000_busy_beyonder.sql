CREATE TABLE `demo_players` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`username_key` text NOT NULL,
	`token_hash` text NOT NULL,
	`status` text DEFAULT 'spectating' NOT NULL,
	`market` text,
	`side` text,
	`margin_cents` integer DEFAULT 0 NOT NULL,
	`live_pnl_cents` integer DEFAULT 0 NOT NULL,
	`last_seen` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_players_username_key_unique` ON `demo_players` (`username_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `demo_players_token_hash_unique` ON `demo_players` (`token_hash`);--> statement-breakpoint
CREATE TABLE `demo_results` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`market` text NOT NULL,
	`side` text NOT NULL,
	`margin_cents` integer NOT NULL,
	`pnl_cents` integer NOT NULL,
	`result` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `demo_players`(`id`) ON UPDATE no action ON DELETE no action
);
