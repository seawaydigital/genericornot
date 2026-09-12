/**
 * Phase 0 integrity fix — bring published data back in line with reality.
 *
 * Two corrections, both derived by `planIntegrityFix`:
 *   1. Rewrite verdict/confidenceScore/totalVotes from actual Vote rows.
 *      The seed used to write these directly with no Vote rows behind them,
 *      so live pages claim vote totals nobody cast.
 *   2. Unpublish approved comparisons outside the pharma categories, which
 *      have no sourced equivalence basis yet.
 *   3. Downgrade evidence marked CONFIRMED with no citation. The seed applied
 *      that badge to 58 entries while supplying 5 links, so most of them
 *      asserted verification a reader has no way to check.
 *
 * Usage:
 *   npx tsx scripts/fix-integrity.ts            # dry run — prints the plan
 *   npx tsx scripts/fix-integrity.ts --apply    # writes, after confirmation
 *
 * Reads DATABASE_URL from .env. Point it at the target database first.
 * Unpublishing sets status to PENDING; the rows and their evidence are kept,
 * so this is reversible by flipping status back to APPROVED.
 */

import "dotenv/config";
import * as readline from "node:readline";
import {
  PrismaClient,
  ComparisonStatus,
  EvidenceConfidence,
  Verdict,
} from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { planIntegrityFix, PHARMA_CATEGORY_SLUGS } from "../src/lib/integrity";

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

async function main() {
  const apply = process.argv.includes("--apply");

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set. Add it to .env.");
    process.exit(1);
  }

  const hostMatch = dbUrl.match(/@([^/]+)/);
  const host = hostMatch ? hostMatch[1] : "(unknown host)";
  console.log(`Target database host: ${host}`);
  console.log(`Mode:                 ${apply ? "APPLY (writes)" : "dry run"}`);
  console.log(`Pharma categories:    ${PHARMA_CATEGORY_SLUGS.join(", ")}`);
  console.log("");

  const adapter = new PrismaNeon({ connectionString: dbUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const comparisons = await prisma.productComparison.findMany({
      select: {
        id: true,
        slug: true,
        status: true,
        verdict: true,
        confidenceScore: true,
        totalVotes: true,
        category: { select: { slug: true } },
        votes: { select: { value: true } },
        evidence: { select: { id: true, confidence: true, url: true } },
      },
    });

    console.log(`Loaded ${comparisons.length} comparisons.`);

    const plan = planIntegrityFix(comparisons);

    const fabricated = plan.counterResets.filter((r) => r.totalVotes === 0);
    console.log("");
    console.log(`Counters to correct:  ${plan.counterResets.length}`);
    console.log(`  ...of which claim votes with no Vote rows at all: ${fabricated.length}`);
    console.log(`Comparisons to unpublish: ${plan.unpublishIds.length}`);
    console.log(
      `Evidence claiming confirmation with no citation: ${plan.evidenceDowngrades.length}`
    );
    console.log("");

    const bySlug = new Map(comparisons.map((c) => [c.id, c.slug]));
    for (const reset of plan.counterResets.slice(0, 10)) {
      const before = comparisons.find((c) => c.id === reset.id);
      console.log(
        `  ${bySlug.get(reset.id)}: ${before?.totalVotes} votes / ${before?.verdict}` +
          ` -> ${reset.totalVotes} votes / ${reset.verdict}`
      );
    }
    if (plan.counterResets.length > 10) {
      console.log(`  ... and ${plan.counterResets.length - 10} more`);
    }

    if (!apply) {
      console.log("");
      console.log("Dry run — nothing written. Re-run with --apply to commit these changes.");
      return;
    }

    console.log("");
    const answer = await prompt(`Apply to ${host}? [y/N] `);
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted.");
      return;
    }

    let counterCount = 0;
    for (const reset of plan.counterResets) {
      await prisma.productComparison.update({
        where: { id: reset.id },
        data: {
          verdict: reset.verdict as Verdict,
          confidenceScore: reset.confidenceScore,
          totalVotes: reset.totalVotes,
        },
      });
      counterCount++;
    }

    const unpublished = await prisma.productComparison.updateMany({
      where: { id: { in: plan.unpublishIds } },
      data: { status: ComparisonStatus.PENDING },
    });

    // Grouped by target tier so this stays a couple of statements rather than
    // one round trip per row.
    const byTier = new Map<string, string[]>();
    for (const downgrade of plan.evidenceDowngrades) {
      const ids = byTier.get(downgrade.confidence) ?? [];
      ids.push(downgrade.id);
      byTier.set(downgrade.confidence, ids);
    }

    let downgradedCount = 0;
    for (const [confidence, ids] of byTier) {
      const result = await prisma.evidence.updateMany({
        where: { id: { in: ids } },
        data: { confidence: confidence as EvidenceConfidence },
      });
      downgradedCount += result.count;
    }

    console.log("");
    console.log(`Corrected counters:   ${counterCount}`);
    console.log(`Unpublished:          ${unpublished.count}`);
    console.log(`Evidence downgraded:  ${downgradedCount}`);
    console.log("Done.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
