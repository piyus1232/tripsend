import { index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { tripMedia } from "./trip-media.model";
import { users } from "./user.model";

export const tripMediaFavorites = pgTable(
  "trip_media_favorites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => tripMedia.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_media_favorites_media_id_user_id_key").on(table.mediaId, table.userId),
    index("trip_media_favorites_user_id_idx").on(table.userId),
  ],
);

export type TripMediaFavoriteRow = typeof tripMediaFavorites.$inferSelect;
export type NewTripMediaFavoriteRow = typeof tripMediaFavorites.$inferInsert;
