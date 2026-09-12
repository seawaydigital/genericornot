import { vi, type Mock } from "vitest";
import { PrismaClient } from "@prisma/client";
import { mockDeep, DeepMockProxy } from "vitest-mock-extended";

vi.mock("@/lib/db", () => ({
  prisma: mockDeep<PrismaClient>(),
}));

import { prisma } from "@/lib/db";
export const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;

/**
 * Prisma's groupBy has an overloaded generic signature that DeepMockProxy
 * cannot see through, so `.mockResolvedValue` is not on its type.
 */
export function asMock(fn: unknown): Mock {
  return fn as Mock;
}
