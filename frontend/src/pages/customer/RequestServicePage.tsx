import { useEffect, type Dispatch, type SetStateAction } from "react";
import { Container } from "@/components/common/Container";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Icon } from "@/components/common/Icon";
import { PageHeading } from "@/components/public/PageHeading";
import { ServiceRequestForm } from "@/components/customer/ServiceRequestForm";
import { services, site } from "@/content/site";
import { serviceRequestAuthPath } from "@/utils/serviceRequestFlow";
import type { ServiceRequestDraft } from "@/types/serviceRequest";
import { dashboardPath } from "@/services/auth";
import { usePublicSession } from "@/components/auth/publicSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { useNavigate } from "react-router-dom";

export default function RequestServicePage({
  draft,
  onChange,
}: {
  draft: ServiceRequestDraft;
  onChange: Dispatch<SetStateAction<ServiceRequestDraft>>;
}) {
  const navigate = useNavigate();
  const { session, loading, error, retry } = usePublicSession();
  useEffect(() => {
    if (session?.passwordChangeRequired) navigate("/change-password", { replace: true });
  }, [session, navigate]);
  const accountStatus = loading
    ? "loading"
    : error
      ? "error"
      : session
        ? session.user.role === "customer"
          ? "customer"
          : "other"
        : "guest";
  return (
    <>
      <PageHeading
        title="Tell us what needs fixing."
        description={
          accountStatus === "guest"
            ? "Choose your services, describe each task, and add photos or videos. Sign in to submit your request."
            : "Choose your services, describe each task, and add photos or videos."
        }
      />
      <section className="py-12 lg:py-16">
        <Container className="grid items-start gap-8 lg:grid-cols-[1.5fr_.8fr] lg:gap-12">
          <div className="rounded-md border border-line p-5 sm:p-8">
            <ServiceRequestForm draft={draft} onChange={onChange} accountStatus={accountStatus} />
          </div>
          <aside className="space-y-6 lg:sticky lg:top-28">
            {accountStatus === "loading" ? (
              <p role="status" className="rounded-md border border-line bg-paper p-6">
                Checking your account…
              </p>
            ) : accountStatus === "error" ? (
              <AuthNotice tone="error" message={error}>
                <button type="button" className="font-semibold underline" onClick={retry}>
                  Check account again
                </button>
              </AuthNotice>
            ) : session && accountStatus === "customer" ? (
              <ButtonLink href="/customer/requests" className="w-full justify-center">
                View my requests
              </ButtonLink>
            ) : session ? (
              <div className="rounded-md border border-line bg-paper p-6">
                <AuthNotice
                  inline
                  tone="warning"
                  message={`Signed in as ${session.user.fullName} (${session.user.role}).`}
                />
                <p className="mt-4 text-sm">
                  Service requests require a customer account. Your current account has a different
                  role.
                </p>
                <ButtonLink
                  href={dashboardPath(session.user.role)}
                  className="mt-5 w-full justify-center"
                >
                  {session.user.role === "technician" ? "View assigned jobs" : "Go to dashboard"}
                </ButtonLink>
              </div>
            ) : (
              <div className="rounded-md border border-line bg-paper p-6">
                <Icon name="lock" className="mb-4 size-7 text-brand" />
                <h2 className="text-2xl leading-tight">Your home. Your account.</h2>
                <p className="mt-4 text-base">
                  Keep your service requests connected to you. Sign in or create a customer account
                  to continue.
                </p>
                <ButtonLink
                  href={serviceRequestAuthPath("register")}
                  className="mt-5 w-full justify-center"
                >
                  Create an account
                </ButtonLink>
                <p className="mt-4 text-sm">Your request won’t be sent until you’re signed in.</p>
              </div>
            )}
            <div className="rounded-md border border-line p-6">
              <h2 className="text-xl">What happens next?</h2>
              <ol className="mt-5 space-y-4">
                {[
                  "The team reviews your issue and confirms availability.",
                  "An inspection helps staff prepare your estimate.",
                  "You approve the work before repairs begin.",
                ].map((text, index) => (
                  <li key={text} className="flex gap-3 text-sm text-muted">
                    <span className="font-mono text-brand">0{index + 1}</span>
                    <span>{text}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-md bg-slate-50 p-6">
              <h2 className="text-lg">Need help choosing?</h2>
              <p className="mt-3 text-sm">
                We offer {services.length} home services. Call the office if you’re unsure which
                category fits.
              </p>
              <a
                href={site.phoneHref}
                className="mt-4 inline-flex items-center gap-2 font-semibold text-brand"
              >
                <Icon name="phone" className="size-4" />
                {site.phone}
              </a>
            </div>
          </aside>
        </Container>
      </section>
    </>
  );
}
