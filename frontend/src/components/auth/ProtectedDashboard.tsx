import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { PageLoadingSkeleton } from "@/components/common/PageLoadingSkeleton";
import { LoadingProgress } from "@/components/common/LoadingProgress";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { AuthNotice } from "./AuthNotice";
import { usePublicSession } from "./publicSessionContext";
import { emptyWorkspaceData } from "@/config/dashboard";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { api, ApiError, dashboardPath, errorMessage, type Role } from "@/services/auth";

export function ProtectedDashboard({ role }: { role?: Role }) {
  const navigate = useNavigate();
  const redirect = useRef(navigate);
  useEffect(() => {
    redirect.current = navigate;
  }, [navigate]);
  const {
    session,
    loading,
    error: sessionError,
    retry: retrySession,
    clear,
    update,
  } = usePublicSession();
  const [staffVersion, setStaffVersion] = useState(0);
  const [bootstrap, setBootstrap] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const userId = session?.user.id,
    userRole = session?.user.role;
  const passwordChangeRequired = session?.passwordChangeRequired;
  const key = `${userId}:${role}:${retry}`;
  const needsBootstrap = role === "staff" || role === "admin";
  useEffect(() => {
    if (!session && !loading && !sessionError) navigate("/login", { replace: true });
    else if (passwordChangeRequired) navigate("/change-password", { replace: true });
    else if (userRole && userRole !== role) navigate(dashboardPath(userRole), { replace: true });
  }, [session, loading, sessionError, passwordChangeRequired, userRole, role, navigate]);
  useEffect(() => {
    if (!userId || userRole !== role || passwordChangeRequired || !needsBootstrap) return;
    let active = true;
    api(`/${role}/dashboard`)
      .then(() => {
        if (active) setBootstrap(key);
      })
      .catch((cause) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.code === "PASSWORD_CHANGE_REQUIRED")
          redirect.current("/change-password", { replace: true });
        else if (cause instanceof ApiError && cause.status === 401) {
          clear();
          redirect.current("/login", { replace: true });
        } else setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [userId, userRole, role, passwordChangeRequired, needsBootstrap, key, clear]);
  async function logout() {
    if (!session || busy) return;
    setBusy(true);
    setError("");
    try {
      await api<void>("/auth/logout", { body: {}, csrfToken: session.csrfToken });
      clear();
      navigate("/login", { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  function retryLoad() {
    setError("");
    if (sessionError || !session) retrySession();
    else setRetry((value) => value + 1);
  }
  const ready =
    session &&
    userRole === role &&
    !passwordChangeRequired &&
    (!needsBootstrap || bootstrap === key);
  const notice = error || sessionError;
  if (ready) {
    const user = session.user,
      basePath = `/${user.role}`;
    return (
      <DashboardSessionContext.Provider
        value={{
          session,
          staffVersion,
          refreshStaff: () => setStaffVersion((value) => value + 1),
          updateProfile: (user) => update({ ...session, user }),
        }}
      >
        <DashboardShell user={user} basePath={basePath} busy={busy} onLogout={() => void logout()}>
          {loading && <LoadingProgress label="Updating your account…" />}
          {notice && (
            <AuthNotice tone="error" message={notice} className="mb-6">
              <button type="button" onClick={retryLoad} className="font-medium underline">
                Try again
              </button>
            </AuthNotice>
          )}
          <DashboardWorkspace user={user} basePath={basePath} data={emptyWorkspaceData} />
        </DashboardShell>
      </DashboardSessionContext.Provider>
    );
  }
  return (
    <div className="min-h-screen bg-paper">
      <Navbar pending />
      <Container className="pt-5 pb-10 sm:pt-6 sm:pb-14">
        {notice ? (
          <div className="rounded-xl border border-line bg-white p-6">
            <h1 className="text-xl">Unable to load your account</h1>
            <AuthNotice tone="error" message={notice} className="mt-4">
              <button onClick={retryLoad} className="font-semibold underline">
                Try again
              </button>
            </AuthNotice>
          </div>
        ) : (
          <PageLoadingSkeleton label="Loading your account…" />
        )}
      </Container>
      <Footer />
    </div>
  );
}
