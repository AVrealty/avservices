import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";

export function AdminQuickLinks({ basePath }: { basePath: string }) {
  const links = [
    {
      title: "User management",
      description: "Manage profiles and account access",
      path: "accounts",
      icon: "users",
    },
    {
      title: "Assigned technicians",
      description: "See who is covering each service",
      path: "assignments",
      icon: "tool",
    },
    {
      title: "Account management",
      description: "Your profile, email, and security",
      path: "profile",
      icon: "user",
    },
  ];
  return (
    <section className="rounded-xl border border-white bg-white/60 p-6">
      <h2 className="mb-3 text-lg font-bold">Workspace</h2>
      <div className="divide-y divide-slate-200/60">
        {links.map((link) => (
          <Link
            key={link.path}
            to={`${basePath}/${link.path}`}
            className="flex items-center gap-3 rounded-lg py-5 hover:bg-white/60"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-950/5 text-brand">
              <Icon name={link.icon} className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold">{link.title}</h3>
              <p className="mt-1 text-xs">{link.description}</p>
            </div>
            <Icon name="chevron" className="size-4 text-slate-500" />
          </Link>
        ))}
      </div>
    </section>
  );
}
