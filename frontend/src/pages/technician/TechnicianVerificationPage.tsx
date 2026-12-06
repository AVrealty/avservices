import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { Icon } from "@/components/common/Icon";
import { site } from "@/content/site";
import type { AuthUser } from "@/services/auth";

export function TechnicianVerificationPage({ user }: { user: AuthUser }) {
  const verified = user.technicianStatus === "verified";
  return (
    <>
      <DashboardHeader
        title="Professional verification"
        description="Your technician verification status."
      />
      <section className="max-w-3xl rounded-xl border border-line bg-white p-6 sm:p-8">
        <div
          className={`mb-6 flex items-start gap-4 rounded-xl border p-5 ${verified ? "border-green-200 bg-green-50" : "border-orange-200 bg-orange-50"}`}
        >
          <Icon
            name="shield"
            className={`mt-1 size-7 ${verified ? "text-green-800" : "text-orange-900"}`}
          />
          <div>
            <h2 className="text-xl">
              {verified ? "Your account is verified" : "Your account is not verified"}
            </h2>
            <p className={`mt-2 text-sm ${verified ? "text-green-900" : "text-orange-950"}`}>
              {verified
                ? "You’re eligible for assignments from the AV Services team."
                : "Contact the office for help with your verification."}
            </p>
          </div>
        </div>
        <h3 className="text-lg">Need help with verification?</h3>
        <p className="mt-3 max-w-xl text-sm">
          Contact the office to discuss your professional verification and the next steps for your
          account.
        </p>
        <div className="mt-5 flex flex-wrap gap-5 text-sm font-medium text-brand">
          <a href={site.phoneHref}>{site.phone}</a>
          <a href={`mailto:${site.email}`}>{site.email}</a>
        </div>
      </section>
    </>
  );
}
