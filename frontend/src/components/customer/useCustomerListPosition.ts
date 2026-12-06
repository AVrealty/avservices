import { useContext, useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { customerListState } from "@/utils/customerListState";

export function useCustomerListPosition(ready: boolean, cursors?: string[]) {
  const location = useLocation(),
    navigation = useNavigationType();
  const viewer = useContext(DashboardSessionContext)?.session.user.id ?? "";
  const url = location.pathname + location.search;
  useEffect(() => {
    const saved = customerListState(viewer, url);
    if (!ready || !saved || (navigation !== "POP" && !location.state?.restoreList)) return;
    const frame = requestAnimationFrame(() =>
      window.scrollTo({ top: saved.scroll, left: 0, behavior: "instant" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [ready, viewer, url, navigation, location.key, location.state]);
  return {
    from: url,
    remember: () => customerListState(viewer, url, { scroll: window.scrollY, cursors }),
    previous: customerListState(viewer, url)?.cursors ?? [],
  };
}
