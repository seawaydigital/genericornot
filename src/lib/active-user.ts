import { getServerSession } from "next-auth";
import { authOptions } from "./auth";
import { prisma } from "./db";

/**
 * The signed-in account behind a write, read from the database rather than
 * the session. Sessions are JWTs minted at sign-in that live for 30 days, so
 * the token alone cannot reflect a suspension, a role change, or a deleted
 * account. Every route that writes on a user's behalf goes through this.
 */
export async function requireActiveUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { error: "Unauthorized", status: 401 } as const;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, createdAt: true, bannedAt: true },
  });
  if (!user) return { error: "Unauthorized", status: 401 } as const;
  if (user.bannedAt) {
    return { error: "This account has been suspended.", status: 403 } as const;
  }

  return { user } as const;
}
