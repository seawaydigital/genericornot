import { ReactNode } from "react";
import Link from "next/link";

interface CardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  href?: string;
}

export function Card({ children, className = "", onClick, href }: CardProps) {
  const isInteractive = !!(onClick || href);
  const baseClasses = `glass rounded-2xl ${
    isInteractive ? "glass-hover card-lift cursor-pointer block" : ""
  } ${className}`;

  if (href) {
    return (
      <Link href={href} className={baseClasses}>
        {children}
      </Link>
    );
  }

  if (onClick) {
    // role="button" + tabIndex without a key handler is focusable but not
    // activatable, so keyboard users can reach the card and go no further.
    return (
      <div
        className={baseClasses}
        onClick={onClick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onClick();
          }
        }}
        role="button"
        tabIndex={0}
      >
        {children}
      </div>
    );
  }

  return <div className={baseClasses}>{children}</div>;
}
