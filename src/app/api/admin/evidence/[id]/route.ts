import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireAdmin();
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const { id } = await params;

  const evidence = await prisma.evidence.findUnique({
    where: { id },
    select: {
      id: true,
      comparison: { select: { slug: true } },
      user: { select: { username: true } },
    },
  });

  if (!evidence) {
    return NextResponse.json({ error: "Evidence not found" }, { status: 404 });
  }

  await prisma.evidence.delete({ where: { id } });

  // Every page that lists evidence is ISR-cached.
  revalidatePath(`/compare/${evidence.comparison.slug}`);
  revalidatePath("/");
  revalidatePath(`/user/${evidence.user.username}`);

  return NextResponse.json({ deleted: id });
}
