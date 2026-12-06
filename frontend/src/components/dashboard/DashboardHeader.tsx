import { useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DashboardHeaderContext, DashboardHeaderLabelsContext } from "./dashboardHeaderContext";

export function DashboardHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const target = useContext(DashboardHeaderContext);
  const showLabels = useContext(DashboardHeaderLabelsContext);
  if (target === null) return null;
  if (!showLabels) {
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        {children && <div className="mb-5 flex flex-wrap justify-end gap-3">{children}</div>}
      </>
    );
  }
  const content = (
    <div
      className={
        target
          ? "flex min-w-0 flex-wrap items-center justify-between gap-3 sm:gap-5"
          : "mb-8 flex flex-wrap items-start justify-between gap-5"
      }
    >
      <div className="min-w-0">
        <h1
          className={
            target
              ? "text-xl leading-tight tracking-tight sm:text-2xl"
              : "text-3xl leading-tight tracking-tight sm:text-4xl"
          }
        >
          {title}
        </h1>
        <p
          className={
            target ? "mt-1 max-w-2xl text-xs sm:text-sm" : "mt-2 max-w-2xl text-sm sm:text-base"
          }
        >
          {description}
        </p>
      </div>
      {children}
    </div>
  );
  return target ? createPortal(content, target) : content;
}
