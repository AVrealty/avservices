export function WorkspaceBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-16 -z-10 h-[650px] overflow-hidden"
    >
      <svg
        viewBox="0 0 1440 650"
        preserveAspectRatio="xMidYMin slice"
        className="h-full w-full opacity-[0.07]"
      >
        <defs>
          <linearGradient id="admin-flag-fade" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="white" />
            <stop offset="1" stopColor="black" />
          </linearGradient>
          <mask id="admin-flag-mask">
            <rect width="1440" height="650" fill="url(#admin-flag-fade)" />
          </mask>
          <pattern id="admin-flag-stars" width="76" height="66" patternUnits="userSpaceOnUse">
            <path d="m38 8 6 17 18 1-14 11 5 18-15-10-15 10 5-18-14-11 18-1z" fill="#173b78" />
          </pattern>
        </defs>
        <g mask="url(#admin-flag-mask)">
          {[0, 1, 2, 3, 4].map((stripe) => (
            <path
              key={stripe}
              d={`M240 ${80 + stripe * 100} C560 ${-80 + stripe * 100} 680 ${220 + stripe * 100} 980 ${65 + stripe * 100} S1300 ${20 + stripe * 100} 1550 ${90 + stripe * 100}`}
              fill="none"
              stroke="#c92636"
              strokeWidth="43"
            />
          ))}
          <rect x="210" y="10" width="380" height="250" fill="url(#admin-flag-stars)" />
        </g>
      </svg>
    </div>
  );
}
