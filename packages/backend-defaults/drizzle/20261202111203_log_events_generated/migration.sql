ALTER TABLE `log_events` ADD `plugin` text GENERATED ALWAYS AS (json_extract(data, '$.plugin')) VIRTUAL;--> statement-breakpoint
ALTER TABLE `log_events` ADD `kind` text GENERATED ALWAYS AS (json_extract(data, '$.kind')) VIRTUAL;--> statement-breakpoint
ALTER TABLE `log_events` ADD `trace_id` text GENERATED ALWAYS AS (json_extract(data, '$.traceId')) VIRTUAL;--> statement-breakpoint
CREATE INDEX `log_events_plugin_idx` ON `log_events` (`plugin`);--> statement-breakpoint
CREATE INDEX `log_events_kind_idx` ON `log_events` (`kind`);--> statement-breakpoint
CREATE INDEX `log_events_trace_id_idx` ON `log_events` (`trace_id`);