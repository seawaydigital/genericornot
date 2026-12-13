import { requireActiveUser } from "./active-user";

/**
 * Admin check against the database role. The role inside the session token
 * was copied at sign-in and lasts 30 days, so trusting it would let a demoted
 * admin keep approving and deleting for weeks.
 */
export async function requireAdmin() {
  const result = await requireActiveUser();
  if ("error" in result) return result;
  if (result.user.role !== "ADMIN") return { error: "Forbidden", status: 403 } as const;
  return result;
}
