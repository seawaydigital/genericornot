import Link from "next/link";

interface EmptyStateProps {
  /** Decorative emoji shown above the title. */
  icon?: string;
  title: string;
  description?: string;
  action?: { label: string; href: string };
  className?: string;
}

export function EmptyState({
  icon = "\u{1F4E6}",
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`rounded-2xl border border-dashed border-gray-200 bg-white/60 px-6 py-12 text-center ${className}`}
    >
      <span className="text-4xl opacity-40" role="img" aria-hidden="true">
        {icon}
      </span>
      <p className="mt-4 text-base font-medium text-gray-900">{title}</p>
      {description && (
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-500 leading-relaxed">
          {description}
        </p>
      )}
      {action && (
        <Link
          href={action.href}
          className="mt-5 inline-flex items-center gap-1 rounded-xl bg-[#0d1b4a] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1e3a7a]"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
