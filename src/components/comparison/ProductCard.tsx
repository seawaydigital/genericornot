import { Card } from "@/components/ui/Card";
import { ProductIcon } from "@/components/ui/ProductIcon";
import { GenericStatusBadge } from "./GenericStatusBadge";
import { computeSavings } from "@/lib/verdict";

interface ProductCardProps {
  slug: string;
  genericProductName: string;
  genericBrand: string;
  genericStore: string;
  genericPrice: number | null;
  nameBrandProductName: string;
  nameBrand: string;
  nameBrandPrice: number | null;
  verdict: string;
  totalVotes: number;
  category?: {
    name: string;
    icon: string;
  };
}

export function ProductCard({
  slug,
  genericProductName,
  genericBrand,
  genericStore,
  genericPrice,
  nameBrandProductName,
  nameBrand,
  nameBrandPrice,
  verdict,
  totalVotes,
  category,
}: ProductCardProps) {
  const savings = computeSavings(genericPrice, nameBrandPrice);

  return (
    <Card href={`/compare/${slug}`} className="p-5 flex flex-col gap-4 h-full">
      {/* Name brand — what the shopper recognises */}
      <div className="flex items-start gap-3">
        <ProductIcon icon={category?.icon} brandName={nameBrand} size="sm" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-gray-900 leading-snug line-clamp-2">
            {nameBrandProductName}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-sm text-gray-600">
            <span className="truncate">{nameBrand}</span>
            {nameBrandPrice !== null && (
              <>
                <span aria-hidden="true" className="text-gray-300">
                  &middot;
                </span>
                <span className="tabular-nums">${Number(nameBrandPrice).toFixed(2)}</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* The verdict */}
      <GenericStatusBadge verdict={verdict} savings={savings} size="sm" />

      {/* The generic — the thing actually being decided about */}
      <div className="mt-auto border-t border-gray-100 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 truncate text-sm font-medium text-gray-700">
            {genericProductName}
          </p>
          {genericPrice !== null && (
            <p className="shrink-0 text-sm font-semibold text-gray-900 tabular-nums">
              ${Number(genericPrice).toFixed(2)}
            </p>
          )}
        </div>
        <p className="mt-0.5 text-xs text-gray-500">
          {genericBrand} &middot; {genericStore} &middot; {totalVotes} vote
          {totalVotes === 1 ? "" : "s"}
        </p>
      </div>
    </Card>
  );
}
