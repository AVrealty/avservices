import brandLogo from "@/assets/images/avrg-logo.png";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { navigation, site } from "@/content/site";
import { Icon } from "@/components/common/Icon";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Container } from "@/components/common/Container";
import { AccountMenu, type AccountNavigationProps } from "./AccountMenu";
import { accountNavigation } from "@/config/accountNavigation";
import { api, errorMessage } from "@/services/auth";
import { usePublicSession } from "@/components/auth/publicSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";

export function Navbar({
  account,
  pending = false,
}: { account?: AccountNavigationProps; pending?: boolean } = {}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { session, error: sessionError, clear } = usePublicSession();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const publicPage = [
    "/",
    "/services",
    "/how-it-works",
    "/about",
    "/contact",
    "/request-service",
  ].includes(pathname);
  async function logout() {
    if (!session || busy) return;
    setBusy(true);
    setError("");
    try {
      await api<void>("/auth/logout", { body: {}, csrfToken: session.csrfToken });
      clear();
      navigate("/login", { replace: true });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const currentAccount =
    account ??
    (publicPage &&
    session &&
    ["customer", "technician"].includes(session.user.role) &&
    !session.passwordChangeRequired
      ? { user: session.user, onLogout: () => void logout(), busy }
      : undefined);
  return (
    <>
      <NavbarContent
        key={pathname}
        pathname={pathname}
        account={currentAccount}
        pending={pending}
      />
      {(error || (!account && publicPage && pathname !== "/request-service" && sessionError)) && (
        <AuthNotice
          tone="error"
          message={error || "Account navigation is unavailable. Please reload to try again."}
        />
      )}
    </>
  );
}

function NavbarContent({
  pathname,
  account,
  pending,
}: {
  pathname: string;
  account?: AccountNavigationProps;
  pending?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  const active = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
      ? ("page" as const)
      : undefined;
  const signedInLinks = account ? accountNavigation(account.user, account.basePath) : undefined;
  const links = signedInLinks?.primary ?? navigation;
  const action = signedInLinks?.action ?? { href: "/request-service", label: "Request a service" };
  const quickLinks = signedInLinks?.quick ?? [
    { href: "/", label: "Home", icon: "home" },
    { href: "/services", label: "Services", icon: "grid" },
    { href: "/how-it-works", label: "Process", icon: "process" },
    { href: "/contact", label: "Contact", icon: "phone" },
    { href: "/account", label: "Account", icon: "user" },
  ];
  const accountActive =
    ["/login", "/register", "/account", "/verify-email", "/auth/google/complete"].includes(
      pathname,
    ) || pathname.endsWith("/dashboard");
  return (
    <>
      <div className="bg-navy text-[11px] text-slate-300">
        <Container className="flex min-h-8 items-center justify-center gap-5 md:justify-between">
          <span className="hidden md:inline">A spirit of service. A place called home.</span>
          <a
            href={site.parentUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 py-1 hover:text-white"
          >
            {site.parent}
            <Icon name="diagonal" className="size-3" />
          </a>
        </Container>
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <Container className="flex h-20 items-center justify-between gap-2 sm:gap-5 lg:h-24">
          <Link to="/" className="flex shrink-0 items-center gap-3" aria-label="AV Services home">
            <img
              src={brandLogo}
              alt="American Veterans Realty Group"
              width={78}
              height={67}
              className="h-[52px] w-[60px] object-contain lg:h-[61px] lg:w-[70px]"
            />
            <span className={`${account ? "hidden sm:block" : ""} h-9 w-px bg-line`} />
            <span
              className={`${account ? "hidden sm:block" : ""} text-[23px] leading-tight font-bold tracking-tight`}
            >
              AV <span className="font-medium">Services</span>
              <small className="mt-1 block font-mono text-[9px] font-semibold tracking-wide text-muted sm:text-[10px]">
                HOME REPAIR & MAINTENANCE
              </small>
            </span>
          </Link>
          <nav
            className="hidden items-center gap-5 text-[15px] font-medium lg:flex xl:gap-7"
            aria-label="Main navigation"
          >
            {pending ? (
              <div aria-hidden="true" className="flex gap-6">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className="h-4 w-20 rounded bg-slate-100 motion-safe:animate-pulse"
                  />
                ))}
              </div>
            ) : (
              links.map((link) => (
                <Link
                  key={link.href}
                  to={link.href}
                  aria-current={active(link.href)}
                  className="py-3 hover:text-brand aria-[current=page]:text-brand aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
                >
                  {link.label}
                </Link>
              ))
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:gap-4">
            {pending ? (
              <span
                aria-hidden="true"
                className="size-10 rounded-full bg-slate-100 motion-safe:animate-pulse"
              />
            ) : account ? (
              <AccountMenu {...account} />
            ) : (
              <Link
                to="/account"
                className="hidden items-center gap-2 text-sm hover:text-brand lg:flex"
              >
                Account
                <Icon name="user" className="size-4" />
              </Link>
            )}
            <ButtonLink href={action.href} className="hidden gap-4 px-4 text-sm lg:inline-flex">
              {action.label}
              <Icon name="diagonal" className="size-4" />
            </ButtonLink>
          </div>
          <button
            ref={toggle}
            type="button"
            className="flex size-11 items-center justify-center rounded border border-line bg-white lg:hidden"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen(!open)}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="none"
              aria-hidden="true"
            >
              {open ? <path d="m6 6 12 12M6 18 18 6" /> : <path d="M3 6h18M3 12h18M3 18h18" />}
            </svg>
          </button>
        </Container>
        <nav
          id="mobile-menu"
          hidden={!open}
          aria-label="Mobile navigation"
          className="absolute top-full w-full max-h-[calc(100dvh_-_190px_-_env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain border-y border-line bg-white shadow-xl lg:hidden"
        >
          <Container className="py-4">
            <Link
              to="/"
              aria-current={active("/")}
              className="block border-b border-line py-3 text-base aria-[current=page]:text-brand"
            >
              Home
            </Link>
            {links.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                aria-current={active(link.href)}
                className="flex items-center justify-between border-b border-line py-3 text-base aria-[current=page]:text-brand"
              >
                {link.label}
                <Icon name="arrow" className="size-4" />
              </Link>
            ))}
            <ButtonLink href={action.href} className="mt-5 w-full">
              {action.label}
              <Icon name="diagonal" className="size-4" />
            </ButtonLink>
            {!account && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <ButtonLink href="/account" variant="outline" className="justify-center">
                  Account
                </ButtonLink>
                <ButtonLink href="/register" className="justify-center">
                  Create account
                </ButtonLink>
              </div>
            )}
            <a href={site.phoneHref} className="mt-5 inline-block text-sm text-muted">
              Call the office · {site.phone}
            </a>
          </Container>
        </nav>
      </header>
      <nav
        aria-label="Mobile quick navigation"
        className={`fixed inset-x-0 bottom-0 z-40 grid ${quickLinks.length === 4 ? "grid-cols-4" : "grid-cols-5"} border-t border-line bg-white px-2 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] shadow-[0_-2px_16px_#0c162606] lg:hidden`}
      >
        {quickLinks.map((link) => (
          <Link
            key={link.href}
            to={link.href}
            aria-current={
              !account && link.label === "Account" && accountActive ? "page" : active(link.href)
            }
            className="flex min-h-[50px] flex-col items-center justify-center gap-1 rounded text-[11px] text-slate-500 aria-[current=page]:bg-rose-50 aria-[current=page]:text-brand"
          >
            <Icon name={link.icon} className="size-[21px]" />
            <span>{link.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
