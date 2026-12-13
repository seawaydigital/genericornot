/**
 * Generate brand<->molecule comparison pages from imported Orange Book data.
 *
 * One page per brand/generic-molecule pair ("is atorvastatin the same as
 * Lipitor"), which is how the question is actually searched. Every strength,
 * form, and manufacturer becomes content within that page.
 *
 * A molecule is skipped when it has no branded Reference Listed Drug, or no
 * marketed AB-rated generic — in both cases there is no equivalence question
 * to answer, and generating the page anyway is how a data-driven site turns
 * into thin content.
 *
 * Usage:
 *   npx tsx scripts/generate-drug-pages.ts                    # dry run
 *   npx tsx scripts/generate-drug-pages.ts --apply
 *   npx tsx scripts/generate-drug-pages.ts --limit 300
 *   npx tsx scripts/generate-drug-pages.ts --molecules top-300.txt
 *
 * --molecules takes a newline-delimited list of FDA active-ingredient strings
 * and restricts generation to those, in that order. Supply a list ranked by
 * prescription volume to launch with the highest-demand pages rather than an
 * arbitrary alphabetical slice.
 *
 * Requires: prisma/import-orange-book.ts to have been run first.
 * Idempotent — upserts on slug, safe to re-run after each monthly refresh.
 */

import "dotenv/config";
import * as fs from "node:fs";
import * as readline from "node:readline";
import { PrismaClient, ComparisonStatus, EquivalenceBasis, Verdict } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { planDrugPage, buildComparisonRecord } from "../src/lib/drug-page";

const PHARMA_CATEGORY_SLUG = "health-otc";

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

function parseArgs() {
  const argv = process.argv.slice(2);
  const apply = argv.includes("--apply");

  const limitIndex = argv.indexOf("--limit");
  const limit = limitIndex >= 0 ? Number(argv[limitIndex + 1]) : null;
  if (limit !== null && (!Number.isFinite(limit) || limit <= 0)) {
    console.error("--limit expects a positive number");
    process.exit(1);
  }

  const moleculesIndex = argv.indexOf("--molecules");
  const moleculesPath = moleculesIndex >= 0 ? argv[moleculesIndex + 1] : null;

  return { apply, limit, moleculesPath };
}

function readMoleculeList(path: string): string[] {
  if (!fs.existsSync(path)) {
    console.error(`Molecule list not found: ${path}`);
    process.exit(1);
  }
  return fs
    .readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

async function main() {
  const { apply, limit, moleculesPath } = parseArgs();

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set. Add it to .env.");
    process.exit(1);
  }

  const hostMatch = dbUrl.match(/@([^/]+)/);
  const host = hostMatch ? hostMatch[1] : "(unknown host)";
  console.log(`Target database host: ${host}`);
  console.log(`Mode:                 ${apply ? "APPLY (writes)" : "dry run"}`);
  console.log(`Molecule list:        ${moleculesPath ?? "all with a branded RLD"}`);
  console.log(`Limit:                ${limit ?? "none"}`);
  console.log("");

  const adapter = new PrismaNeon({ connectionString: dbUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const category = await prisma.category.findUnique({
      where: { slug: PHARMA_CATEGORY_SLUG },
      select: { id: true },
    });
    if (!category) {
      console.error(`No category with slug "${PHARMA_CATEGORY_SLUG}". Seed first.`);
      process.exit(1);
    }

    const totalRows = await prisma.fdaDrug.count();
    if (totalRows === 0) {
      console.error("No FdaDrug rows. Run prisma/import-orange-book.ts first.");
      process.exit(1);
    }
    console.log(`FdaDrug rows available: ${totalRows}`);

    // Candidate molecules: those with a branded RLD. The AB-rated-generic
    // requirement is enforced by planDrugPage, which sees all the rows.
    let molecules: string[];
    if (moleculesPath) {
      molecules = readMoleculeList(moleculesPath);
    } else {
      const grouped = await prisma.fdaDrug.groupBy({
        by: ["activeIngredient"],
        where: { rld: true, tradeName: { not: null } },
      });
      molecules = grouped.map((g) => g.activeIngredient).sort();
    }

    if (limit !== null) molecules = molecules.slice(0, limit);
    console.log(`Candidate molecules:    ${molecules.length}`);
    console.log("");

    const records = [];
    let skipped = 0;

    for (const molecule of molecules) {
      const rows = await prisma.fdaDrug.findMany({
        where: { activeIngredient: molecule },
        select: {
          activeIngredient: true,
          strength: true,
          dosageForm: true,
          route: true,
          teCode: true,
          abRating: true,
          rld: true,
          applicant: true,
          tradeName: true,
          marketingStatus: true,
        },
      });

      const plan = planDrugPage(rows);
      if (!plan) {
        skipped++;
        continue;
      }
      records.push(buildComparisonRecord(plan, category.id));
    }

    console.log(`Pages to generate:      ${records.length}`);
    console.log(`Skipped (no brand or no marketed AB-rated generic): ${skipped}`);
    console.log("");

    for (const record of records.slice(0, 10)) {
      console.log(`  ${record.slug}  (${record.isPrescription ? "Rx" : "OTC"})`);
    }
    if (records.length > 10) {
      console.log(`  ... and ${records.length - 10} more`);
    }

    const withCaution = records.filter((r) => r.clinicalCaution !== null);
    if (withCaution.length > 0) {
      console.log("");
      console.log(`Narrow therapeutic index (will carry a caution): ${withCaution.length}`);
      for (const record of withCaution.slice(0, 5)) {
        console.log(`  ${record.slug}`);
      }
    }

    if (!apply) {
      console.log("");
      console.log("Dry run — nothing written. Re-run with --apply to create these pages.");
      return;
    }

    console.log("");
    const answer = await prompt(`Write ${records.length} pages to ${host}? [y/N] `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted.");
      return;
    }

    let created = 0;
    let updated = 0;

    for (const record of records) {
      const { slug, equivalenceBasis, status, verdict, ...rest } = record;

      // Refresh the sourced fields on re-run, but never touch votes or the
      // status of a page an admin may have deliberately unpublished.
      const existing = await prisma.productComparison.findUnique({
        where: { slug },
        select: { id: true },
      });

      await prisma.productComparison.upsert({
        where: { slug },
        create: {
          ...rest,
          slug,
          equivalenceBasis: equivalenceBasis as EquivalenceBasis,
          status: status as ComparisonStatus,
          verdict: verdict as Verdict,
        },
        update: {
          activeIngredient: rest.activeIngredient,
          strength: rest.strength,
          dosageForm: rest.dosageForm,
          isPrescription: rest.isPrescription,
          equivalenceBasis: equivalenceBasis as EquivalenceBasis,
          equivalenceSource: rest.equivalenceSource,
          equivalenceSourceUrl: rest.equivalenceSourceUrl,
          equivalenceCheckedAt: rest.equivalenceCheckedAt,
          clinicalCaution: rest.clinicalCaution,
        },
      });

      if (existing) updated++;
      else created++;
    }

    console.log("");
    console.log(`Created: ${created}`);
    console.log(`Updated: ${updated}`);
    console.log("Done.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
