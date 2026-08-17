import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const biteEvents = sqliteTable(
  "bite_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    keeperName: text("keeper_name").notNull(),
    severity: text("severity").notNull(),
    happenedAt: text("happened_at").notNull(),
    notes: text("notes").notNull().default(""),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("bite_events_happened_at_idx").on(table.happenedAt)],
);

export const applications = sqliteTable(
  "applications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull().unique(),
    purpose: text("purpose").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    reason: text("reason").notNull(),
    pledged: integer("pledged", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("pending"),
    adminNote: text("admin_note").notNull().default(""),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    reviewedAt: text("reviewed_at"),
  },
  (table) => [
    index("applications_status_idx").on(table.status),
    index("applications_created_at_idx").on(table.createdAt),
  ],
);
