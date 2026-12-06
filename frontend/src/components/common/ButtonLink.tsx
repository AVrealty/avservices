import type { AnchorHTMLAttributes } from "react";
import { Link } from "react-router-dom";

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: "primary" | "outline" | "white";
};

export function ButtonLink({
  href,
  children,
  variant = "primary",
  className = "",
  ...props
}: ButtonLinkProps) {
  const variants = {
    primary: "border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark",
    outline:
      "border-slate-300 bg-transparent text-navy hover:border-navy hover:bg-navy hover:text-white",
    white: "border-white bg-white text-navy hover:border-slate-100 hover:bg-slate-100",
  };
  const classes = `inline-flex min-h-[50px] items-center justify-between gap-6 rounded border px-5 py-3.5 text-base leading-snug font-semibold transition-colors ${variants[variant]} ${className}`;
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
