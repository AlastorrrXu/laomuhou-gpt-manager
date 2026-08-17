CREATE TABLE `applications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`purpose` text NOT NULL,
	`duration_minutes` integer NOT NULL,
	`reason` text NOT NULL,
	`pledged` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`admin_note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`reviewed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `applications_code_unique` ON `applications` (`code`);--> statement-breakpoint
CREATE INDEX `applications_status_idx` ON `applications` (`status`);--> statement-breakpoint
CREATE INDEX `applications_created_at_idx` ON `applications` (`created_at`);--> statement-breakpoint
CREATE TABLE `bite_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keeper_name` text NOT NULL,
	`severity` text NOT NULL,
	`happened_at` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bite_events_happened_at_idx` ON `bite_events` (`happened_at`);