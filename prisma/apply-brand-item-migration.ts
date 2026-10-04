/**
 * Add the BrandItem table and ProductComparison.brandItemId without dropping
 * anything, so the previously deployed code keeps working until the new code
 * is live. Mirrors the objects `prisma db push` would create for the schema,
 * so a later push finds nothing to change here.
 *
 * Usage:
 *   npx tsx prisma/apply-brand-item-migration.ts
 *
 * Idempotent — every statement is guarded. Asks for confirmation first.
 */

import "dotenv/config";
import * as readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const steps: Array<{ name: string; sql: string }> = [
  {
    name: "Create BrandItem table",
    sql: `CREATE TABLE IF NOT EXISTS "BrandItem" (
      "id" TEXT NOT NULL,
      "slug" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "brand" TEXT NOT NULL,
      "size" TEXT,
      "categoryId" TEXT NOT NULL,
      "status" "ComparisonStatus" NOT NULL DEFAULT 'PENDING',
      "submittedById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "BrandItem_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: "Unique BrandItem.slug",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS "BrandItem_slug_key" ON "BrandItem"("slug")`,
  },
  {
    name: "Index BrandItem.categoryId",
    sql: `CREATE INDEX IF NOT EXISTS "BrandItem_categoryId_idx" ON "BrandItem"("categoryId")`,
  },
  {
    name: "Index BrandItem.status",
    sql: `CREATE INDEX IF NOT EXISTS "BrandItem_status_idx" ON "BrandItem"("status")`,
  },
  {
    name: "FK BrandItem.categoryId -> Category",
    sql: `DO $$ BEGIN
      ALTER TABLE "BrandItem" ADD CONSTRAINT "BrandItem_categoryId_fkey"
        FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "FK BrandItem.submittedById -> User",
    sql: `DO $$ BEGIN
      ALTER TABLE "BrandItem" ADD CONSTRAINT "BrandItem_submittedById_fkey"
        FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "Add ProductComparison.brandItemId",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "brandItemId" TEXT`,
  },
  {
    name: "Index ProductComparison.brandItemId",
    sql: `CREATE INDEX IF NOT EXISTS "ProductComparison_brandItemId_idx" ON "ProductComparison"("brandItemId")`,
  },
  {
    name: "FK ProductComparison.brandItemId -> BrandItem",
    sql: `DO $$ BEGIN
      ALTER TABLE "ProductComparison" ADD CONSTRAINT "ProductComparison_brandItemId_fkey"
        FOREIGN KEY ("brandItemId") REFERENCES "BrandItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
];

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const host = new URL(url).host;
  console.log(`Brand item migration target: ${host}\n`);

  const answer = await prompt(`Apply ${steps.length} additive steps to ${host}? [y/N] `);
  if (answer.trim().toLowerCase() !== "y") {
    console.log("Aborted.");
    return;
  }

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  let failed = 0;
  for (const step of steps) {
    process.stdout.write(`${step.name}... `);
    try {
      await prisma.$executeRawUnsafe(step.sql);
      console.log("✓");
    } catch (err) {
      failed++;
      const e = err as { meta?: { message?: string }; message?: string };
      console.log(`✗  ${e?.meta?.message ?? e?.message ?? err}`);
    }
  }
  await prisma.$disconnect();

  if (failed) {
    console.log(`\nFinished with ${failed} error(s) — see above.`);
    process.exit(1);
  }
  console.log("\nDone. Next: deploy, then run scripts/build-brand-items.ts.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
