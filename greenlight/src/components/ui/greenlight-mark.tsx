export default function GreenlightMark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="2.5" width="20" height="5.5" rx="2.75" fill="var(--accent)" />
      <rect x="2" y="9.25" width="14" height="5.5" rx="2.75" fill="var(--accent)" />
      {/* the final, narrowest bar — green for "cleared to ship" */}
      <rect x="2" y="16" width="8" height="5.5" rx="2.75" fill="#22c55e" />
    </svg>
  );
}
