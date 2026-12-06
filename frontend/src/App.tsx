import { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import HomePage from "@/pages/public/HomePage";
import ServicesPage from "@/pages/public/ServicesPage";
import HowItWorksPage from "@/pages/public/HowItWorksPage";
import AboutPage from "@/pages/public/AboutPage";
import ContactPage from "@/pages/public/ContactPage";
import TermsPage from "@/pages/public/TermsPage";
import PrivacyPolicyPage from "@/pages/public/PrivacyPolicyPage";
import { CookieNotice } from "@/components/public/CookieNotice";
import LoginPage from "@/pages/auth/LoginPage";
import RegisterPage from "@/pages/auth/RegisterPage";
import VerifyEmailPage from "@/pages/auth/VerifyEmailPage";
import PasswordRecoveryPage from "@/pages/auth/PasswordRecoveryPage";
import GoogleCompletePage from "@/pages/auth/GoogleCompletePage";
import { ProtectedDashboard } from "@/components/auth/ProtectedDashboard";
import CustomerDashboardPage from "@/pages/customer/CustomerDashboardPage";
import TechnicianDashboardPage from "@/pages/technician/TechnicianDashboardPage";
import StaffDashboardPage from "@/pages/staff/StaffDashboardPage";
import AdminDashboardPage from "@/pages/admin/AdminDashboardPage";
import NotFoundPage from "@/pages/common/NotFoundPage";
import RequestServicePage from "@/pages/customer/RequestServicePage";
import { createServiceRequestDraft } from "@/utils/serviceRequestFlow";
import { dashboardNavigation, roleLabels } from "@/config/dashboard";
import type { Role } from "@/services/auth";
import { PublicSession } from "@/components/auth/PublicSession";
import { ToastProvider } from "@/components/notifications/ToastProvider";
import { RouteLoadingProgress } from "@/components/common/RouteLoadingProgress";

const DashboardPreview = import.meta.env.DEV ? lazy(() => import("@/dev/DashboardPreview")) : null;
const ChangePasswordPage = lazy(() => import("@/pages/auth/ChangePasswordPage"));

const metadata: Record<string, [string, string]> = {
  "/terms-and-conditions": [
    "Terms & Conditions",
    "Terms for using AV Services and requesting home repair and maintenance.",
  ],
  "/privacy-policy": [
    "Privacy Policy",
    "How AV Services handles account, service request, and payment information.",
  ],
  "/": [
    "Home Repair & Maintenance",
    "Home repairs, handled with care. AV Services serves San Antonio, Round Rock, and Killeen.",
  ],
  "/services": ["Our Services", "Explore ten AV Services home repair and maintenance services."],
  "/how-it-works": [
    "How It Works",
    "Inspection, estimates, approval, customer-purchased parts, repair, and review.",
  ],
  "/about": [
    "About Us",
    "Meet AV Services, the home maintenance expansion of American Veterans Realty Group.",
  ],
  "/contact": ["Contact", "Request a service. Call (512) 888-4207 or email info@avrealtytx.com."],
  "/request-service": [
    "Request a Service",
    "Report a home maintenance issue with a service category, property details, photos, and videos.",
  ],
  "/login": ["Log In", "Log in to AV Services as a customer or technician."],
  "/register": ["Create an Account", "Register as an AV Services customer or technician."],
  "/verify-email": ["Verify Email", "Verify your AV Services email address."],
  "/forgot-password": ["Forgot Password", "Request an AV Services password reset code."],
  "/change-password": ["Change Password", "Set your AV Services staff password."],
  "/reset-password": ["Reset Password", "Reset your AV Services password."],
  "/auth/google/complete": ["Google Sign-in", "Complete your AV Services sign-in."],
  "/account": ["Your Account", "Open your AV Services dashboard."],
  ...Object.fromEntries(
    ["customer", "technician", "staff", "admin"].map((role) => [
      `/${role}/dashboard`,
      ["Your Dashboard", "Your AV Services account dashboard."] as [string, string],
    ]),
  ),
};

function RouteEffects() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const workspaceMatch = pathname.match(
      /^\/(?:preview\/)?(customer|technician|staff|admin)(?:\/([^/]+))?/,
    );
    const workspaceRole = workspaceMatch?.[1] as Role | undefined;
    const workspacePage = workspaceRole
      ? dashboardNavigation[workspaceRole].find(
          (item) => item.path === (workspaceMatch?.[2] ?? "dashboard"),
        )
      : undefined;
    const [title, description] = (workspaceRole
      ? [
          `${workspacePage?.label ?? "Request details"} | ${roleLabels[workspaceRole]}`,
          "Your AV Services workspace.",
        ]
      : metadata[pathname]) ?? ["Page Not Found", "Find your way back to AV Services."];
    document.title = `${title} | AV Services`;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    const frame = requestAnimationFrame(() => {
      let target: HTMLElement | null = null;
      try {
        target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
      } catch {
        /* Malformed external fragments must not crash verification/navigation. */
      }
      if (target) target.scrollIntoView({ block: "start" });
      else window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const workspace =
    pathname === "/account" ||
    /^\/(customer|technician|staff|admin)(\/|$)/.test(pathname) ||
    (import.meta.env.DEV && pathname.startsWith("/preview/"));
  // Keep the unsubmitted draft in memory while navigating to Login/Register.
  const [serviceRequestDraft, setServiceRequestDraft] = useState(createServiceRequestDraft);
  return (
    <ToastProvider>
      <PublicSession>
        <RouteEffects />
        <RouteLoadingProgress />
        <a
          href="#main-content"
          className="fixed top-2 left-4 z-[100] -translate-y-24 border-2 border-navy bg-white px-5 py-3 focus:translate-y-0"
        >
          Skip to content
        </a>
        {!workspace && <Navbar />}
        <main id="main-content">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/terms-and-conditions" element={<TermsPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route
              path="/request-service"
              element={
                <RequestServicePage draft={serviceRequestDraft} onChange={setServiceRequestDraft} />
              }
            />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route
              path="/change-password"
              element={
                <Suspense
                  fallback={
                    <p role="status" className="p-8">
                      Loading password form…
                    </p>
                  }
                >
                  <ChangePasswordPage />
                </Suspense>
              }
            />
            <Route
              path="/forgot-password"
              element={<PasswordRecoveryPage key="forgot" mode="forgot" />}
            />
            <Route
              path="/reset-password"
              element={<PasswordRecoveryPage key="reset" mode="reset" />}
            />
            <Route path="/auth/google/complete" element={<GoogleCompletePage />} />
            <Route path="/account" element={<ProtectedDashboard />} />
            <Route path="/customer/*" element={<CustomerDashboardPage />} />
            <Route path="/technician/*" element={<TechnicianDashboardPage />} />
            <Route path="/staff/*" element={<StaffDashboardPage />} />
            <Route path="/admin/*" element={<AdminDashboardPage />} />
            {DashboardPreview && (
              <Route
                path="/preview/:role/*"
                element={
                  <Suspense
                    fallback={
                      <p role="status" className="p-8">
                        Loading design preview…
                      </p>
                    }
                  >
                    <DashboardPreview />
                  </Suspense>
                }
              />
            )}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
        {!workspace && <Footer />}
        <CookieNotice />
      </PublicSession>
    </ToastProvider>
  );
}
