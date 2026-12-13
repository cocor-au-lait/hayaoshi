CREATE TABLE `host_rooms` (
	`host_id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `host_rooms_code_unique` ON `host_rooms` (`code`);