import brandLogoWhite from "@/assets/images/avrg-logo-white.png";
import { Link } from "react-router-dom";
import { navigation, site } from "@/content/site";
import { Container } from "@/components/common/Container";
import { Icon } from "@/components/common/Icon";
import { usePublicSession } from "@/components/auth/publicSessionContext";
import type { AccountNavigationProps } from "./AccountMenu";
import { openCookieNotice } from "@/utils/cookieNotice";

export function Footer({
  account,
  compact = false,
}: { account?: AccountNavigationProps; compact?: boolean } = {}) {
  const { session } = usePublicSession();
  const user =
    account?.user ??
    (session &&
    !session.passwordChangeRequired &&
    ["customer", "technician"].includes(session.user.role)
      ? session.user
      : undefined);
  const basePath = account?.basePath ?? `/${user?.role}`;
  if (compact && user?.role === "customer")
    return (
      <footer className="border-t border-line bg-white pb-[calc(82px+env(safe-area-inset-bottom))] text-slate-600 lg:pb-0">
        <Container className="flex flex-wrap items-center justify-between gap-5 py-6">
          <div>
            <Link to="/" className="text-base font-semibold text-navy">
              AV Services
            </Link>
            <p className="mt-1 text-xs">
              © {new Date().getFullYear()} {site.parent}
            </p>
          </div>
          <nav aria-label="Account footer" className="flex flex-wrap gap-x-5 gap-y-3 text-xs">
            <button type="button" onClick={openCookieNotice} className="hover:text-brand">
              Cookie notice
            </button>
            <Link to="/terms-and-conditions" className="hover:text-brand">
              Terms &amp; Conditions
            </Link>
            <Link to="/privacy-policy" className="hover:text-brand">
              Privacy Policy
            </Link>
            <Link to={`${basePath}/requests`} className="hover:text-brand">
              Your service requests
            </Link>
            <Link to={`${basePath}/estimates`} className="hover:text-brand">
              View your estimates
            </Link>
            <Link to={`${basePath}/appointments`} className="hover:text-brand">
              View your appointments
            </Link>
            <Link to={`${basePath}/profile`} className="hover:text-brand">
              Manage your account
            </Link>
            <Link to="/contact" className="hover:text-brand">
              Contact the team
            </Link>
          </nav>
        </Container>
      </footer>
    );
  return (
    <footer className="bg-navy pt-12 pb-[calc(82px+env(safe-area-inset-bottom))] text-slate-300 lg:pb-0 lg:pt-16">
      <Container>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 pb-12 lg:grid-cols-[1.3fr_.7fr_1fr_1.1fr] lg:gap-10">
          <div className="col-span-2 lg:col-span-1">
            <img
              src={brandLogoWhite}
              alt={site.parent}
              width={100}
              height={86}
              loading="lazy"
              className="mb-5 h-auto w-24"
            />
            <Link to="/" className="text-xl font-semibold text-white hover:underline">
              AV Services
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-300">
              Home repair and maintenance from the team at {site.parent}. Helping you care for your
              home, from everyday repairs to ongoing upkeep.
            </p>
            <a
              href={site.parentUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex items-center gap-3 text-xs hover:text-white"
            >
              Meet our parent company
              <Icon name="diagonal" className="size-3.5" />
            </a>
          </div>
          <div>
            <h2 className="mb-5 text-sm font-medium text-slate-400">Explore</h2>
            <div className="flex flex-col items-start gap-3 text-sm">
              <Link to="/" className="hover:text-white">
                Home
              </Link>
              {navigation.map((link) => (
                <Link key={link.href} to={link.href} className="hover:text-white">
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
          <div>
            <h2 className="mb-5 text-sm font-medium text-slate-400">Your account</h2>
            <div className="flex flex-col items-start gap-3 text-sm">
              {user ? (
                <>
                  <Link to={`${basePath}/profile`} className="hover:text-white">
                    Manage your account
                  </Link>
                  <Link
                    to={`${basePath}/${user.role === "technician" ? "jobs" : "requests"}`}
                    className="hover:text-white"
                  >
                    {user.role === "technician"
                      ? "Your assigned services"
                      : "Your service requests"}
                  </Link>
                  <Link
                    to={`${basePath}/${user.role === "technician" ? "schedule" : "appointments"}`}
                    className="hover:text-white"
                  >
                    View your appointments
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/login" className="hover:text-white">
                    Log in
                  </Link>
                  <Link to="/register" className="hover:text-white">
                    Register as a customer
                  </Link>
                  <Link to="/register#account-type" className="hover:text-white">
                    Register as a technician
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="col-span-2 border-t border-white/15 pt-6 lg:col-span-1 lg:border-0 lg:pt-0">
            <h2 className="mb-5 text-sm font-medium text-slate-400">Let’s connect</h2>
            <a href={site.phoneHref} className="mb-3 block text-lg hover:text-white">
              {site.phone}
            </a>
            <a href={`mailto:${site.email}`} className="block break-all text-base hover:text-white">
              {site.email}
            </a>
            <p className="mt-5 text-sm text-slate-400">
              Have a project in mind?
              <br />
              Ask the team about service availability in your area.
            </p>
          </div>
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-white/15 py-6 text-xs text-slate-400 md:flex-row">
          <span>
            © {site.copyrightYear} {site.parent} · AV Services
          </span>
          <span>Texas roots. A spirit of service.</span>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-3">
            <button type="button" onClick={openCookieNotice} className="hover:text-white">
              Cookie notice
            </button>
            <Link to="/terms-and-conditions" className="hover:text-white">
              Terms &amp; Conditions
            </Link>
            <Link to="/privacy-policy" className="hover:text-white">
              Privacy Policy
            </Link>
          </nav>
        </div>
      </Container>
    </footer>
  );
}
