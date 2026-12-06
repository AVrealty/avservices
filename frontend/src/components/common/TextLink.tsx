import type { AnchorHTMLAttributes } from "react";
import { Link } from "react-router-dom";

type TextLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function TextLink({ href, children, className = "", ...props }: TextLinkProps) {
  const classes = `inline-flex items-center gap-4 text-base font-semibold transition-colors hover:text-brand ${className}`;
  return /^(https?:|mailto:|tel:)/.test(href) ? (
    <a href={href} className={classes} {...props}>
      {children}
    </a>
  ) : (
    <Link to={href} className={classes} {...props}>
      {children}
    </Link>
  );
}
