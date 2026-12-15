"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import ThemeToggle from "@/components/ui/theme-toggle";
import GreenlightMark from "@/components/ui/greenlight-mark";
import type { User, Campaign, UserRole } from "@/types";

interface SidebarProps {
  user: User | null;
  campaigns: Pick<Campaign, "id" | "name" | "status">[];
  pendingCount?: number;
  // Set only for Trilho students: their own documents are the whole navigation.
  studentAssets?: { id: string; name: string }[];
}

const NAV: { href: string; label: string; icon: React.FC<{ className?: string }>; roles: UserRole[] }[] = [
  { href: "/dashboard",      label: "Dashboard",      icon: DashboardIcon, roles: ["marketing_lead", "reviewer", "creator"] },
  { href: "/campaigns",      label: "Campaigns",      icon: CampaignsIcon, roles: ["marketing_lead", "reviewer", "creator"] },
  { href: "/assets",         label: "Asset review",   icon: AssetIcon,     roles: ["marketing_lead", "reviewer", "creator"] },
  { href: "/approval-paths", label: "Approval paths", icon: PathsIcon,     roles: ["marketing_lead"] },
  { href: "/audit-trail",    label: "Audit trail",    icon: AuditIcon,     roles: ["marketing_lead", "reviewer"] },
  { href: "/team",           label: "Team",           icon: TeamIcon,      roles: ["marketing_lead"] },
  { href: "/settings",       label: "Settings",       icon: SettingsIcon,  roles: ["marketing_lead", "reviewer", "creator"] },
];

export default function Sidebar({ user, campaigns, pendingCount = 0, studentAssets }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  const isStudent = studentAssets !== undefined;
  const visibleNav = isStudent
    ? []
    : NAV.filter(({ roles }) => user?.role ? roles.includes(user.role as UserRole) : false);

  return (
    <aside className="w-56 shrink-0 flex flex-col h-full" style={{ background: "var(--sidebar-bg)" }}>
      {/* Logo */}
      <div className="px-5 pt-6 pb-5">
        <div className="flex items-center gap-2.5">
          <GreenlightMark size={20} className="shrink-0" />
          <span className="text-sm font-semibold text-white tracking-tight">Greenlight</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 pb-4 space-y-0.5 overflow-y-auto">
        {visibleNav.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));
          return (
            <Link
              key={href}
              href={href}
              className={`sidebar-link flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm ${
                active
                  ? "bg-white/10 text-white font-medium"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-zinc-500"}`} />
              <span className="flex-1">{label}</span>
              {href === "/dashboard" && pendingCount > 0 && (
                <span className="flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-red-500 text-white tabular-nums">
                  {pendingCount > 9 ? "9+" : pendingCount}
                </span>
              )}
            </Link>
          );
        })}

        {isStudent && (
          <div>
            <p className="px-3 pb-2 text-[10px] font-semibold text-zinc-600 uppercase tracking-widest">
              My documents
            </p>
            {studentAssets.map((a) => {
              const active = pathname === `/assets/${a.id}`;
              return (
                <Link
                  key={a.id}
                  href={`/assets/${a.id}`}
                  className={`sidebar-link flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm ${
                    active
                      ? "bg-white/10 text-white font-medium"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                >
                  <AssetIcon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-zinc-500"}`} />
                  <span className="flex-1 truncate">{a.name}</span>
                </Link>
              );
            })}
          </div>
        )}

        {/* Active campaigns */}
        {campaigns.length > 0 && (
          <div className="pt-5">
            <p className="px-3 pb-2 text-[10px] font-semibold text-zinc-600 uppercase tracking-widest">
              Active
            </p>
            {campaigns.map((c) => (
              <Link
                key={c.id}
                href={`/campaigns/${c.id}`}
                className="sidebar-link flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-zinc-500 hover:bg-white/5 hover:text-zinc-300 transition-colors"
              >
                <span className="w-1 h-1 rounded-full bg-green-500 shrink-0" />
                <span className="truncate">{c.name}</span>
              </Link>
            ))}
          </div>
        )}
      </nav>

      {/* User */}
      {user && (
        <div className="px-2 py-3 border-t border-white/5">
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg">
            <div className="w-6 h-6 rounded-full bg-zinc-700 flex items-center justify-center shrink-0">
              <span className="text-[10px] font-semibold text-zinc-300">
                {user.full_name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-zinc-300 truncate">{user.full_name}</p>
              <p className="text-[10px] text-zinc-600 truncate capitalize">{isStudent ? "Student" : user.role.replace("_", " ")}</p>
            </div>
            <ThemeToggle className="w-7 h-7 text-zinc-500 hover:text-zinc-200 hover:bg-white/5" />
            <button onClick={handleSignOut} className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-white/5 transition-colors" title="Sign out">
              <SignOutIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}

function DashboardIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" /></svg>;
}
function CampaignsIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" /></svg>;
}
function AssetIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" /></svg>;
}
function PathsIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 16.875h3.375m0 0h3.375m-3.375 0V13.5m0 3.375v3.375M6 10.5h2.25a2.25 2.25 0 002.25-2.25V6a2.25 2.25 0 00-2.25-2.25H6A2.25 2.25 0 003.75 6v2.25A2.25 2.25 0 006 10.5zm0 9.75h2.25A2.25 2.25 0 0010.5 18v-2.25a2.25 2.25 0 00-2.25-2.25H6a2.25 2.25 0 00-2.25 2.25V18A2.25 2.25 0 006 20.25zm9.75-9.75H18a2.25 2.25 0 002.25-2.25V6A2.25 2.25 0 0018 3.75h-2.25A2.25 2.25 0 0013.5 6v2.25a2.25 2.25 0 002.25 2.25z" /></svg>;
}
function AuditIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
}
function SignOutIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" /></svg>;
}
function TeamIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" /></svg>;
}
function SettingsIcon({ className }: { className?: string }) {
  return <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 010 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 010-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;
}
