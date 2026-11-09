"use client";

interface Props { count: number }

export default function NotificationBadge({ count }: Props) {
  if (count === 0) return null;
  return (
    <span className="ml-auto flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-red-500 text-white tabular-nums">
      {count > 9 ? "9+" : count}
    </span>
  );
}
