import type { CSSProperties, ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  filter: <path d="M3 4h18l-7 8v8l-4-2v-6Z" />,
  headset: (
    <>
      <path d="M4 14v-3a8 8 0 0 1 16 0v3m0 4v1a3 3 0 0 1-3 3h-3" />
      <rect x="2" y="11" width="5" height="8" rx="2" />
      <rect x="17" y="11" width="5" height="8" rx="2" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 11h18m-13 4h1m6 0h1" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="18" rx="2" />
      <rect x="9" y="2" width="6" height="4" rx="1" />
      <path d="M9 11h6m-6 4h6" />
    </>
  ),
  document: (
    <>
      <path d="M14 2H5v20h14V7ZM14 2v5h5M8 12h8m-8 4h6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-3a6 6 0 0 1 12 0v3m1-17a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  logout: (
    <>
      <path d="M9 4H4v16h5m6-12 4 4-4 4m-7-4h11" />
    </>
  ),
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  diagonal: <path d="M6 18 18 6M6 6h12v12" />,
  home: (
    <>
      <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <path d="M9 21v-8h6v8" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  phone: <path d="m7 3 3 5-3 2a15 15 0 0 0 7 7l2-3 5 3-1 4C10 23 1 14 3 4Z" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  process: (
    <>
      <circle cx="5" cy="5" r="2" />
      <circle cx="19" cy="19" r="2" />
      <path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9" />
    </>
  ),
  water: (
    <>
      <path d="M12 3S5 11 5 15a7 7 0 0 0 14 0c0-4-7-12-7-12Z" />
      <path d="M8 15a4 4 0 0 0 4 4" />
    </>
  ),
  bolt: <path d="m13 2-9 12h7l-1 8L21 9h-8Z" />,
  fan: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M10 10C1 4 12-2 14 5l-1 5m1 1c9-6 12 6 5 7l-5-5m-4 0C7 23-2 15 5 12l5-1" />
    </>
  ),
  leaf: (
    <>
      <path d="M20 3C8 1 1 8 5 16s18 5 15-13Z" />
      <path d="M3 22 16 9" />
    </>
  ),
  tool: <path d="M14 6a6 6 0 0 0-7 8l-4 4a2 2 0 0 0 3 3l5-5a6 6 0 0 0 8-8l-4 4-3-3 4-4Z" />,
  paint: (
    <>
      <rect x="3" y="3" width="14" height="7" rx="1" />
      <path d="M17 6h4v7h-9v3" />
      <rect x="10" y="16" width="4" height="6" rx="1" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 9 4v6c0 5-9 9-9 9s-9-4-9-9V7Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
      <path d="M21 2v4m-2-2h4" />
    </>
  ),
  roof: (
    <>
      <path d="m2 11 10-9 10 9M5 9v12h14V9M9 21v-7h6v7" />
    </>
  ),
  appliance: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M5 7h14M8 4.5h1m5 0h2" />
      <circle cx="12" cy="14" r="4" />
      <path d="M8 14c2-2 5 2 8 0" />
    </>
  ),
  pin: (
    <>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
    </>
  ),
  camera: (
    <>
      <path d="M3 7h4l2-3h6l2 3h4v13H3Z" />
      <circle cx="12" cy="13" r="4" />
    </>
  ),
  play: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m10 8 6 4-6 4Z" />
    </>
  ),
  close: <path d="m6 6 12 12M6 18 18 6" />,
};

export function Icon({
  name,
  className = "size-[22px]",
  style,
}: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`shrink-0 ${className}`}
      style={style}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.tool}
    </svg>
  );
}
