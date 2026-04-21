/**
 * Orange Book importer.
 *
 * Usage:
 *   npx tsx prisma/import-orange-book.ts <path-to-products.txt>
 *
 * Idempotent — safe to re-run monthly. Upserts on (applNo, productNo).
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { ORANGE_BOOK_HEADER, parseOrangeBookRow } from "./orange-book-parser";

const BATCH_SIZE = 100;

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
  const headerCols = lines[0].split("|").map((s) => s.trim());
  if (headerCols.length !== ORANGE_BOOK_HEADER.length) {
    console.warn(
      `Warning: header has ${headerCols.length} cols, expected ${ORANGE_BOOK_HEADER.length}. Parser will reject rows with wrong count.`,
    );
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let batch: ReturnType<typeof parseOrangeBookRow>[] = [];

  async function flush() {
    const valid = batch.filter((r): r is NonNullable<typeof r> => r !== null);
    for (const rec of valid) {
      try {
        const existing = await prisma.fdaDrug.findUnique({
          where: { applNo_productNo: { applNo: rec.applNo, productNo: rec.productNo } },
          select: { id: true },
        });
        await prisma.fdaDrug.upsert({
          where: { applNo_productNo: { applNo: rec.applNo, productNo: rec.productNo } },
          create: rec,
          update: rec,
        });
        if (existing) updated++;
        else inserted++;
      } catch (err) {
        console.error(`Failed to upsert ${rec.applNo}/${rec.productNo}: ${(err as Error).message}`);
        skipped++;
      }
    }
    batch = [];
  }

  for (let i = 1; i < lines.length; i++) {
    const parsed = parseOrangeBookRow(lines[i]);
    if (parsed === null) {
      console.warn(`line ${i + 1}: skipped (malformed row)`);
      skipped++;
      continue;
    }
    batch.push(parsed);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  if (batch.length) await flush();

  console.log(
    `Import complete: ${inserted} inserted, ${updated} updated, ${skipped} skipped, ${inserted + updated + skipped} total processed`,
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
