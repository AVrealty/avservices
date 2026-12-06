import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";

export function EmptyState({
  title,
  description,
  icon = "clipboard",
  action,
}: {
  title: string;
  description: string;
  icon?: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-5 grid size-14 place-items-center rounded-2xl border border-line bg-slate-50 text-slate-500">
        <Icon name={icon} className="size-6" />
      </span>
      <h3 className="text-lg">{title}</h3>
      <p className="mt-2 max-w-sm text-sm">{description}</p>
      {action && (
        <Link
          to={action.href}
          className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand"
        >
          {action.label}
          <Icon name="arrow" className="size-4" />
        </Link>
      )}
    </div>
  );
}
