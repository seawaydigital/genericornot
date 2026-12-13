import type { Metadata } from "next";
import { SubmitForm } from "./submit-form";

export const metadata: Metadata = { title: "Add an item — GenericOrNot" };

interface PageProps {
  searchParams: Promise<{ brandItem?: string | string[] }>;
}

// Server wrapper so the form can be prefilled from ?brandItem= without
// useSearchParams, which would need a Suspense boundary.
export default async function SubmitPage({ searchParams }: PageProps) {
  const { brandItem } = await searchParams;
  const slug = Array.isArray(brandItem) ? brandItem[0] : brandItem;
  return <SubmitForm initialBrandItemSlug={slug ?? null} />;
}
