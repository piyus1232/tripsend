import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { trips } from "./trip.model";
import { users } from "./user.model";

export interface CollageSlot {
  slotId: string;
  mediaId: string | null;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface SingleCollageDocument {
  version: 1;
  slots: CollageSlot[];
  caption: string;
}

export interface CarouselCollageDocument {
  version: 2;
  slides: Array<{ slideId: string; slots: CollageSlot[]; caption: string; cutout?: boolean; cutoutX?: number; cutoutY?: number; cutoutScale?: number }>;
  sharedSlots?: CollageSlot[];
}

export type CollageDocument = SingleCollageDocument | CarouselCollageDocument;

export const collageProjects = pgTable(
  "collage_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    creatorUserId: uuid("creator_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    templateId: text("template_id").notNull(),
    title: text("title").notNull(),
    document: jsonb("document").$type<CollageDocument>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("collage_projects_creator_trip_updated_idx").on(
      table.creatorUserId,
      table.tripId,
      table.updatedAt,
    ),
  ],
);

export type CollageProjectRow = typeof collageProjects.$inferSelect;
