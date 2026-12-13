/**
 * Orange Book importer.
 *
 * Usage:
 *   npx tsx prisma/import-orange-book.ts <path-to-products.txt>
 *
 * Safe to re-run monthly — uses createMany with skipDuplicates, so existing
 * rows (matched on the (applNo, productNo) unique key) are left untouched and
 * only genuinely-new approvals are added. Field-level updates to existing rows
 * are out of scope for this importer; they are rare in practice (FDA product
 * identifiers are stable once assigned).
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { ORANGE_BOOK_HEADER, parseOrangeBookRow } from "./orange-book-parser";

const BATCH_SIZE = 500;
// Log progress every N rows so long imports give operator feedback.
const PROGRESS_INTERVAL = 5000;

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: npx tsx prisma/import-orange-book.ts <products.txt>");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const adapter = new PrismaNeon({ connectionString });
  const prisma = new PrismaClient({ adapter });

  let raw: string;
  try {
    // Strip leading UTF-8 BOM if present — FDA files sometimes include it,
    // and the parser's `.trim()` does not remove BOM characters.
    raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  } catch (err) {
    console.error(`Could not read ${path}: ${(err as Error).message}`);
    process.exit(1);
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    console.error("File has no data rows");
    process.exit(1);
  }

  // Validate header matches what we expect (best-effort)
  const headerCols = lines[0].split("~").map((s) => s.trim());
  if (headerCols.length !== ORANGE_BOOK_HEADER.length) {
    console.warn(
      `Warning: header has ${headerCols.length} cols, expected ${ORANGE_BOOK_HEADER.length}. Parser will reject rows with wrong count.`,
    );
  }

  let inserted = 0;
  let skipped = 0; // rows already in DB on re-run (createMany skipDuplicates)
  let malformed = 0;
  let failed = 0;
  let processed = 0;
  let batch: ReturnType<typeof parseOrangeBookRow>[] = [];

  async function flush() {
    const valid = batch.filter((r): r is NonNullable<typeof r> => r !== null);
    batch = [];
    if (valid.length === 0) return;
    try {
      const result = await prisma.fdaDrug.createMany({
        data: valid,
        skipDuplicates: true,
      });
      inserted += result.count;
      skipped += valid.length - result.count;
    } catch (e) {
      // Whole batch failed — record all as failed and log a single summary.
      failed += valid.length;
      console.error(
        `Batch of ${valid.length} failed: ${e instanceof Error ? e.message : e}`,
      );
    }
  }

  for (let i = 1; i < lines.length; i++) {
    const parsed = parseOrangeBookRow(lines[i]);
    processed++;
    if (parsed === null) {
      malformed++;
      continue;
    }
    batch.push(parsed);
    if (batch.length >= BATCH_SIZE) await flush();
    if (processed % PROGRESS_INTERVAL === 0) {
      console.log(
        `  progress: ${processed}/${lines.length - 1} rows processed, ${inserted} inserted, ${skipped} existed, ${malformed} malformed`,
      );
    }
  }
  if (batch.length) await flush();

  const total = inserted + skipped + malformed + failed;
  console.log(
    `Import complete: ${inserted} inserted, ${skipped} existed (skipped), ${malformed} malformed, ${failed} failed, ${total} total processed`,
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
