import type { BrandItem, Category, ProductComparison, User } from "@prisma/client";

/**
 * Prisma types prices as Decimal, but the mocked client never converts and
 * route code calls Number() on them, so plain numbers are what tests want.
 */
type ComparisonRow = Omit<ProductComparison, "genericPrice" | "nameBrandPrice"> & {
  genericPrice: number | null;
  nameBrandPrice: number | null;
};

/**
 * A complete ProductComparison row. Tests override only what they assert on,
 * so a new column does not break every fixture in the suite.
 */
export function makeComparison(overrides: Partial<ComparisonRow> = {}): ProductComparison {
  const row: ComparisonRow = {
    id: "comp-1",
    slug: "generic-cereal-vs-frosted-flakes",
    genericProductName: "Generic Cereal",
    genericBrand: "Store Brand",
    genericStore: "Walmart",
    genericPrice: 2.99,
    genericImageUrl: null,
    nameBrandProductName: "Frosted Flakes",
    nameBrand: "Kellogg's",
    nameBrandPrice: 4.99,
    nameBrandImageUrl: null,
    categoryId: "cat-1",
    verdict: "PENDING",
    confidenceScore: 0,
    totalVotes: 0,
    status: "APPROVED",
    rejectionReason: null,
    submittedById: null,
    lastVerifiedAt: null,
    flaggedOutdated: false,
    flagCount: 0,
    activeIngredient: null,
    strength: null,
    dosageForm: null,
    route: null,
    isPrescription: null,
    equivalenceBasis: "UNVERIFIED",
    equivalenceSource: null,
    equivalenceSourceUrl: null,
    equivalenceCheckedAt: null,
    clinicalCaution: null,
    goodRxUrl: null,
    costPlusUrl: null,
    amazonPharmacyUrl: null,
    typicalSavingsPctMin: null,
    typicalSavingsPctMax: null,
    allergenNotes: null,
    brandItemId: null,
    createdAt: new Date("2026-04-01"),
    updatedAt: new Date("2026-04-01"),
    ...overrides,
  };
  return row as unknown as ProductComparison;
}

export function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: "cat-1",
    name: "Grocery",
    slug: "grocery",
    icon: "\u{1F6D2}",
    comparisonCount: 0,
    ...overrides,
  };
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    username: "test-123",
    email: "test@test.com",
    name: "Test User",
    image: null,
    role: "USER",
    bannedAt: null,
    createdAt: new Date("2026-01-01"),
    ...overrides,
  };
}

/** A next-auth session shaped like the augmented Session type. */
export function makeSession(overrides: Partial<ReturnType<typeof makeUser>> = {}) {
  const u = makeUser(overrides);
  return {
    user: { id: u.id, name: u.name, email: u.email, image: u.image, role: u.role, username: u.username },
    expires: "2099-01-01",
  };
}

export function makeBrandItem(overrides: Partial<BrandItem> = {}): BrandItem {
  return {
    id: "bi-1",
    slug: "general-mills-cheerios",
    name: "Cheerios",
    brand: "General Mills",
    size: null,
    categoryId: "cat-1",
    status: "APPROVED",
    submittedById: null,
    createdAt: new Date("2026-04-01"),
    updatedAt: new Date("2026-04-01"),
    ...overrides,
  };
}
