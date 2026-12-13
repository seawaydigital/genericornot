import { Card } from "@/components/ui/Card";
import { ProductIcon } from "@/components/ui/ProductIcon";
import { brandedName } from "@/lib/seo";
import { formatCommunityRead } from "@/lib/vote-labels";
import type { CommunityRead } from "@/lib/verdict";

export interface BrandItemCardProps {
  slug: string;
  name: string;
  brand: string;
  categoryIcon: string;
  alternativeCount: number;
  bestSavings: number | null;
  topAlternative?: { brand: string; read: CommunityRead } | null;
}

export function BrandItemCard({
  slug,
  name,
  brand,
  categoryIcon,
  alternativeCount,
  bestSavings,
  topAlternative = null,
}: BrandItemCardProps) {
  return (
    <Card href={`/item/${slug}`} className="p-5 flex flex-col gap-4 h-full">
      <div className="flex items-start gap-3">
        <ProductIcon icon={categoryIcon} brandName={brand} size="sm" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-gray-900 leading-snug line-clamp-2">
            {brandedName(brand, name)}
          </h3>
          <p className="mt-0.5 text-sm text-gray-600">
            {alternativeCount} store brand{alternativeCount === 1 ? "" : "s"}
          </p>
        </div>
        {bestSavings !== null && bestSavings > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            Save up to {bestSavings}%
          </span>
        )}
      </div>
      {topAlternative && (
        <p className="mt-auto border-t border-gray-100 pt-3 text-sm text-gray-700">
          <span className="font-medium">{topAlternative.brand}</span>
          <span className="text-gray-500"> · {formatCommunityRead(topAlternative.read)}</span>
        </p>
      )}
    </Card>
  );
}
