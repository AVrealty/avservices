import type { ReactNode } from "react";

export function Container({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto w-[calc(100%_-_2.5rem)] max-w-[1240px] md:w-[calc(100%_-_4rem)] xl:w-[calc(100%_-_6rem)] ${className}`}
    >
      {children}
    </div>
  );
}
