import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

async function main() {
  const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const n = await prisma.fdaDrug.count();
  console.log(`Total FdaDrug rows: ${n}`);

  for (const trade of ["LIPITOR", "ZOLOFT", "ADVIL", "IBUPROFEN"]) {
    const rows = await prisma.fdaDrug.findMany({
      where: { tradeName: trade },
      take: 3,
      select: {
        applNo: true, productNo: true, activeIngredient: true, strength: true,
        dosageForm: true, route: true, teCode: true, marketingStatus: true, rld: true,
      },
    });
    console.log(`\n${trade} (${rows.length} rows):`);
    for (const r of rows) {
      console.log(`  ${r.applNo}/${r.productNo} ${r.activeIngredient} ${r.strength} ${r.dosageForm}/${r.route} TE=${r.teCode ?? "-"} ${r.marketingStatus} RLD=${r.rld}`);
    }
  }

  const ibuprofenGenerics = await prisma.fdaDrug.count({
    where: { activeIngredient: "IBUPROFEN", teCode: { startsWith: "AB" } },
  });
  console.log(`\nIbuprofen AB-rated generics: ${ibuprofenGenerics}`);

  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
