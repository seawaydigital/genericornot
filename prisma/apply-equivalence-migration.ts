/**
 * Add the equivalence columns to ProductComparison without dropping anything.
 *
 * `prisma db push` for this schema also drops the unused fdaGenericDrugId
 * column, which the previously deployed code still selects. Running that in
 * one shot breaks production for the window between the push and the deploy.
 * This script applies only the additive half so the old and new code both
 * work; run `npx prisma db push` afterwards, once the new code is live, to
 * drop the column.
 *
 * Usage:
 *   npx tsx prisma/apply-equivalence-migration.ts
 *
 * Idempotent — every statement is guarded with IF NOT EXISTS.
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const steps: Array<{ name: string; sql: string }> = [
  {
    name: "Create EquivalenceBasis enum",
    // Declaration order is load-bearing: list queries sort on it, and
    // Postgres orders enums by declaration. Strongest evidence first.
    sql: `DO $$ BEGIN
      CREATE TYPE "EquivalenceBasis" AS ENUM (
        'REGULATORY_BIOEQUIVALENT', 'IDENTICAL_FORMULATION', 'SPEC_MATCH',
        'SAME_MANUFACTURER', 'DIFFERS', 'UNVERIFIED'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "Add equivalenceBasis",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "equivalenceBasis" "EquivalenceBasis" NOT NULL DEFAULT 'UNVERIFIED'`,
  },
  {
    name: "Add equivalenceSource",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "equivalenceSource" TEXT`,
  },
  {
    name: "Add equivalenceSourceUrl",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "equivalenceSourceUrl" TEXT`,
  },
  {
    name: "Add equivalenceCheckedAt",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "equivalenceCheckedAt" TIMESTAMP(3)`,
  },
  {
    name: "Add clinicalCaution",
    sql: `ALTER TABLE "ProductComparison" ADD COLUMN IF NOT EXISTS "clinicalCaution" TEXT`,
  },
  {
    name: "Index activeIngredient (join key to FdaDrug)",
    sql: `CREATE INDEX IF NOT EXISTS "ProductComparison_activeIngredient_idx" ON "ProductComparison"("activeIngredient")`,
  },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const host = new URL(url).host;
  console.log(`Applying equivalence migration to: ${host}\n`);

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
  console.log("\nDone. Deploy the new code, then run `npx prisma db push` to drop fdaGenericDrugId.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
