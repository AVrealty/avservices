import { useState, type ReactNode } from "react";
import { Icon } from "@/components/common/Icon";
export function ExpandableSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: () => ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="group rounded-xl border border-line bg-white"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
        else
          event.currentTarget.querySelectorAll("video").forEach((video) => {
            if (!video.paused) video.pause();
          });
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-6 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-semibold text-navy">{title}</span>
          {description && <span className="mt-1 block text-sm text-muted">{description}</span>}
        </span>
        <Icon
          name="chevron"
          className="size-5 shrink-0 transition-transform group-open:rotate-90"
        />
      </summary>
      {opened && <div className="border-t border-line p-5 sm:p-6">{children()}</div>}
    </details>
  );
}
