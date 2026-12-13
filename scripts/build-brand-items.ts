/**
 * Group existing grocery and household comparisons into BrandItem hubs.
 *
 * Usage:
 *   npx tsx scripts/build-brand-items.ts            # dry run — prints the plan
 *   npx tsx scripts/build-brand-items.ts --apply    # writes, after confirmation
 *
 * Reads DATABASE_URL from .env. Idempotent: rows that already belong to a hub
 * are skipped. Review the "near duplicates" and "mixed categories" sections of
 * the dry run and fix the source rows before applying.
 */

import "dotenv/config";
import * as readline from "node:readline";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { planBrandItems } from "../src/lib/brand-items";
import { PHARMA_CATEGORY_SLUGS } from "../src/lib/integrity";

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
  const apply = process.argv.includes("--apply");
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set. Add it to .env.");
    process.exit(1);
  }
  const host = new URL(dbUrl).host;
  console.log(`Target database host: ${host}`);
  console.log(`Mode:                 ${apply ? "APPLY (writes)" : "dry run"}\n`);

  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: dbUrl }) });

  try {
    const [rows, existing] = await Promise.all([
      prisma.productComparison.findMany({
        where: { brandItemId: null },
        select: {
          id: true,
          status: true,
          nameBrand: true,
          nameBrandProductName: true,
          categoryId: true,
          brandItemId: true,
          category: { select: { slug: true } },
        },
      }),
      prisma.brandItem.findMany({ select: { slug: true } }),
    ]);

    const plan = planBrandItems(rows, {
      excludeCategorySlugs: PHARMA_CATEGORY_SLUGS,
      takenSlugs: new Set(existing.map((e) => e.slug)),
    });

    const attached = plan.items.reduce((n, i) => n + i.comparisonIds.length, 0);
    console.log(`Unattached comparisons loaded: ${rows.length}`);
    console.log(`Brand items to create:         ${plan.items.length}`);
    console.log(`Comparisons to attach:         ${attached}\n`);

    for (const item of plan.items) {
      console.log(
        `  /item/${item.slug}  ${item.brand} — ${item.name}  (${item.status}, ${item.comparisonIds.length} alt)`
      );
    }

    if (plan.mixedCategories.length) {
      console.log("\nGroups spanning more than one category (most common category wins):");
      for (const m of plan.mixedCategories) console.log(`  ${m.key}: ${m.categoryIds.join(", ")}`);
    }
    if (plan.nearDuplicates.length) {
      console.log("\nNear-duplicate keys (NOT merged — fix the source rows if these are the same item):");
      for (const [a, b] of plan.nearDuplicates) console.log(`  "${a}"  ~  "${b}"`);
    }

    if (!apply) {
      console.log("\nDry run — nothing written. Re-run with --apply to commit these changes.");
      return;
    }

    const answer = await prompt(`\nCreate ${plan.items.length} brand items on ${host}? [y/N] `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted.");
      return;
    }

    let created = 0;
    for (const item of plan.items) {
      const id = randomUUID();
      await prisma.$transaction([
        prisma.brandItem.create({
          data: {
            id,
            slug: item.slug,
            name: item.name,
            brand: item.brand,
            categoryId: item.categoryId,
            status: item.status,
          },
        }),
        prisma.productComparison.updateMany({
          where: { id: { in: item.comparisonIds }, brandItemId: null },
          data: { brandItemId: id },
        }),
      ]);
      created++;
    }
    console.log(`\nCreated ${created} brand items. Done.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
