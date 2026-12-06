import { useState } from "react";

export function UserAvatar({
  name,
  url,
  small = false,
}: {
  name: string;
  url?: string | null;
  small?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-navy-soft font-semibold text-white ${small ? "size-9 text-xs" : "size-12 text-sm"}`}
      aria-hidden="true"
    >
      {url && failedUrl !== url ? (
        <img
          src={url}
          alt=""
          className="size-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join("")
      )}
    </span>
  );
}
