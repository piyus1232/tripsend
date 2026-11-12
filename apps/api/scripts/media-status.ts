/**
 * Manual-testing helper: shows what the media worker has done.
 *   bun scripts/media-status.ts
 */
import { desc } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMedia } from "@/models";

const rows = await db
  .select()
  .from(tripMedia)
  .orderBy(desc(tripMedia.createdAt))
  .limit(15);

if (rows.length === 0) {
  console.log("no media rows");
  process.exit(0);
}

const counts = new Map<string, number>();
for (const row of rows) counts.set(row.processingStatus, (counts.get(row.processingStatus) ?? 0) + 1);

console.log("\n  most recent 15 uploads\n");
console.log(
  "  " +
    "status".padEnd(11) +
    "dimensions".padEnd(13) +
    "duration".padEnd(10) +
    "rot".padEnd(5) +
    "thumb".padEnd(7) +
    "prev".padEnd(6) +
    "filename",
);
console.log("  " + "-".repeat(84));

for (const row of rows) {
  const dims = row.width ? `${row.width}x${row.height}` : "—";
  const dur = row.durationMs ? `${(row.durationMs / 1000).toFixed(1)}s` : "—";
  console.log(
    "  " +
      row.processingStatus.padEnd(11) +
      dims.padEnd(13) +
      dur.padEnd(10) +
      String(row.rotation).padEnd(5) +
      (row.thumbnailKey ? "yes" : "no").padEnd(7) +
      (row.previewKey ? "yes" : "no").padEnd(6) +
      row.originalFilename.slice(0, 32),
  );
}

console.log(
  "\n  totals: " +
    [...counts.entries()].map(([k, v]) => `${k}=${v}`).join("  ") +
    "\n",
);
process.exit(0);
