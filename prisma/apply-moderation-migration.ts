/**
 * Add User.bannedAt and the OutdatedFlag table without dropping anything, so
 * the previously deployed code keeps working until the new code is live.
 * Mirrors exactly what `prisma migrate diff` generates for the schema change,
 * so a later `prisma db push` finds nothing to change here.
 *
 * Usage:
 *   npx tsx prisma/apply-moderation-migration.ts
 *
 * Idempotent — every statement is guarded. Asks for confirmation first.
 */

import "dotenv/config";
import * as readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const steps: Array<{ name: string; sql: string }> = [
  {
    name: "Add User.bannedAt",
    sql: `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bannedAt" TIMESTAMP(3)`,
  },
  {
    name: "Create OutdatedFlag table",
    sql: `CREATE TABLE IF NOT EXISTS "OutdatedFlag" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "comparisonId" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "OutdatedFlag_pkey" PRIMARY KEY ("id")
    )`,
  },
  {
    name: "Index OutdatedFlag.comparisonId",
    sql: `CREATE INDEX IF NOT EXISTS "OutdatedFlag_comparisonId_idx" ON "OutdatedFlag"("comparisonId")`,
  },
  {
    name: "Unique OutdatedFlag (userId, comparisonId)",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS "OutdatedFlag_userId_comparisonId_key" ON "OutdatedFlag"("userId", "comparisonId")`,
  },
  {
    name: "FK OutdatedFlag.userId -> User",
    sql: `DO $$ BEGIN
      ALTER TABLE "OutdatedFlag" ADD CONSTRAINT "OutdatedFlag_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  },
  {
    name: "FK OutdatedFlag.comparisonId -> ProductComparison",
    sql: `DO $$ BEGIN
      ALTER TABLE "OutdatedFlag" ADD CONSTRAINT "OutdatedFlag_comparisonId_fkey"
        FOREIGN KEY ("comparisonId") REFERENCES "ProductComparison"("id") ON DELETE CASCADE ON UPDATE CASCADE;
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
  console.log(`Moderation migration target: ${host}\n`);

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
  console.log("\nDone. The moderation code (flags, suspensions) can now be deployed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
