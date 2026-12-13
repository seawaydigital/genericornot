"use client";

import { useState } from "react";
import Image from "next/image";
import { getBrandLogoUrl } from "@/lib/brand-logos";

interface ProductIconProps {
  icon?: string;
  imageUrl?: string;
  brandName?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeClasses = {
  sm: "w-12 h-12 text-2xl",
  md: "w-20 h-20 text-4xl",
  lg: "w-[120px] h-[120px] text-5xl",
};

const sizePx = {
  sm: 48,
  md: 80,
  lg: 120,
};

export function ProductIcon({
  icon = "\u{1F4E6}",
  imageUrl,
  brandName,
  size = "md",
  className = "",
}: ProductIconProps) {
  const logoUrl = imageUrl ?? (brandName ? getBrandLogoUrl(brandName, sizePx[size] * 2) : null);
  // logo.dev 404s for brands it does not know; fall back to the category emoji
  // rather than leaving an empty square.
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = logoUrl !== null && !logoFailed;

  return (
    <div
      className={`flex items-center justify-center rounded-2xl bg-gray-50 border border-gray-200 ${sizeClasses[size]} ${className}`}
    >
      {showLogo ? (
        <Image
          src={logoUrl}
          // The brand name is always rendered as text beside this icon, so the
          // logo is decorative and announcing it again is just noise.
          alt=""
          width={sizePx[size]}
          height={sizePx[size]}
          className="object-contain rounded-xl"
          unoptimized
          onError={() => setLogoFailed(true)}
        />
      ) : (
        <span role="img">{icon}</span>
      )}
    </div>
  );
}
