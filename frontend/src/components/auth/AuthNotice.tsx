import { useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { ToastContext } from "@/components/notifications/toastContext";

export type AuthNoticeTone = "error" | "warning" | "success";

const styles = {
  error: {
    title: "Unable to continue",
    colors: "border-red-200 bg-red-50 text-red-900",
  },
  warning: {
    title: "Please note",
    colors: "border-orange-200 bg-orange-50 text-orange-950",
  },
  success: {
    title: "Success",
    colors: "border-green-200 bg-green-50 text-green-900",
  },
};

export function AuthNotice({
  tone,
  message,
  children,
  autoFocus = false,
  className = "",
  inline = false,
}: {
  tone: AuthNoticeTone;
  message: string;
  children?: ReactNode;
  autoFocus?: boolean;
  className?: string;
  inline?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const toasts = useContext(ToastContext);
  const id = useId();
  const style = styles[tone];
  const floating = Boolean(toasts) && !inline;

  useEffect(() => {
    if (floating) toasts?.show({ id, tone, message });
  }, [floating, toasts, id, tone, message]);

  useEffect(() => {
    if (!floating) return;
    return () => {
      if (tone !== "success") toasts?.dismiss(id);
    };
  }, [floating, toasts, id, tone]);

  useEffect(() => {
    if (!autoFocus || floating) return;
    container.current?.focus({ preventScroll: true });
  }, [autoFocus, floating, message, tone]);

  // Recovery controls stay on the page after the short-lived notification disappears.
  if (floating)
    return children ? (
      <div className={`flex flex-wrap items-center gap-4 text-sm ${className}`}>{children}</div>
    ) : null;

  return (
    <div
      ref={container}
      tabIndex={-1}
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      aria-atomic="true"
      className={`scroll-mt-36 rounded border p-4 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${style.colors} ${className}`}
    >
      <p className="font-semibold text-inherit">{style.title}</p>
      <p className="mt-1 text-inherit">{message}</p>
      {children && <div className="mt-3 flex flex-wrap items-center gap-4">{children}</div>}
    </div>
  );
}
