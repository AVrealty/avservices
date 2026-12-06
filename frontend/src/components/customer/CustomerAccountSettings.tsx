import { lazy, Suspense, useState } from "react";
import type { AuthUser } from "@/services/auth";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { Icon } from "@/components/common/Icon";
import { SectionLoadingSkeleton } from "@/components/common/PageLoadingSkeleton";
const ProfileEditor = lazy(() =>
  import("@/components/dashboard/ProfileEditor").then((m) => ({ default: m.ProfileEditor })),
);
const PictureEditor = lazy(() =>
  import("@/components/dashboard/ProfilePictureEditor").then((m) => ({
    default: m.ProfilePictureEditor,
  })),
);
const EmailSettings = lazy(() =>
  import("./CustomerEmailSettings").then((m) => ({ default: m.CustomerEmailSettings })),
);
const PasswordSettings = lazy(() =>
  import("./CustomerPasswordSettings").then((m) => ({ default: m.CustomerPasswordSettings })),
);
const PaymentHistory = lazy(() =>
  import("./CustomerPaymentHistory").then((m) => ({ default: m.CustomerPaymentHistory })),
);

export function CustomerAccountSettings({
  user,
  preview = false,
}: {
  user: AuthUser;
  preview?: boolean;
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const completed = [
    Boolean(user.fullName.trim()),
    Boolean(user.phone),
    Boolean(user.avatarUrl),
  ].filter(Boolean).length;
  const sections = [
    {
      id: "email",
      title: "Email address",
      description: "Change and verify your account email",
      content: <EmailSettings />,
    },
    {
      id: "security",
      title: "Security",
      description: "Manage your password and account access",
      content: <PasswordSettings />,
    },
    {
      id: "payments",
      title: "Payment history",
      description: "View past payments and paid invoices",
      content: <PaymentHistory />,
    },
  ].filter((section) => section.id !== "payments" || user.role === "customer");
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
      <h1 className="sr-only">Account management</h1>
      <nav
        aria-label="Account settings"
        className="rounded-xl border border-line bg-white p-3 lg:sticky lg:top-28"
      >
        <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Your account
        </p>
        {[{ id: "profile", title: "Profile" }, ...sections].map((section) => (
          <a
            key={section.id}
            href={`#account-${section.id}`}
            onClick={() => setOpened((o) => ({ ...o, [section.id]: true }))}
            className="flex items-center justify-between rounded-lg px-3 py-3 text-sm font-medium hover:bg-slate-50 hover:text-brand"
          >
            {section.title}
            <Icon name="chevron" className="size-4" />
          </a>
        ))}
        <div className="mx-3 mt-3 border-t border-line pt-4 pb-2">
          <p className="text-xs font-semibold text-muted">Profile completion · {completed} of 3</p>
          <progress
            aria-label="Profile completion"
            value={completed}
            max={3}
            className="mt-3 block h-1.5 w-full accent-brand"
          />
          <p className="mt-2 text-xs text-muted">Phone and picture are optional.</p>
        </div>
      </nav>
      <div className="min-w-0 space-y-5">
        <section
          id="account-profile"
          aria-label="Profile details"
          className="scroll-mt-32 rounded-xl border border-line bg-white p-6 sm:p-8"
        >
          <div className="flex items-center gap-4">
            <UserAvatar name={user.fullName} url={user.avatarUrl} />
            <div className="min-w-0">
              <h2 className="text-xl font-bold">{user.fullName}</h2>
              <p className="mt-1 break-all text-sm text-muted">{user.email}</p>
            </div>
          </div>
          <Suspense fallback={<SectionLoadingSkeleton />}>
            <ProfileEditor user={user} compact />
            <PictureEditor user={user} />
          </Suspense>
        </section>
        {sections.map((section) => (
          <details
            key={section.id}
            id={`account-${section.id}`}
            open={Boolean(opened[section.id])}
            onToggle={(event) => {
              const open = event.currentTarget.open;
              setOpened((o) => (o[section.id] === open ? o : { ...o, [section.id]: open }));
            }}
            className="group scroll-mt-32 rounded-xl border border-line bg-white"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl p-5 hover:bg-slate-50 sm:p-7 [&::-webkit-details-marker]:hidden">
              <div>
                <h2 className="text-base font-semibold">{section.title}</h2>
                <p className="mt-1 text-sm text-muted">{section.description}</p>
              </div>
              <Icon name="chevron" className="size-5 transition-transform group-open:rotate-90" />
            </summary>
            {opened[section.id] !== undefined && (
              <Suspense fallback={<SectionLoadingSkeleton />}>
                {preview ? (
                  <p className="p-6 text-sm text-muted">
                    Design preview only. Sign in to manage these settings.
                  </p>
                ) : (
                  section.content
                )}
              </Suspense>
            )}
          </details>
        ))}
      </div>
    </div>
  );
}
