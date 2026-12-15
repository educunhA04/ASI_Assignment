import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// The versioned integration API authenticates with an API key in the route
// handlers, not with a session. Nothing else is public.
export function isPublicApiPath(pathname: string): boolean {
  return pathname === "/api/v1" || pathname.startsWith("/api/v1/");
}

// The Trilho access-link landing authenticates with its token, and the expired
// page must render without a session. Only these two exact paths.
export function isPublicTrilhoPath(pathname: string): boolean {
  return pathname === "/trilho/open" || pathname === "/trilho/expired";
}

const STUDENT_ASSET_PATH = /^\/assets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A Trilho student only has their own document page; everything else
// (dashboard, campaigns, audit trail, team, …) sends them back to it.
// UX only: RLS is what keeps other data out of reach.
export function studentRedirectPath(pathname: string): "allow" | "redirect" {
  return STUDENT_ASSET_PATH.test(pathname) ? "allow" : "redirect";
}

export async function middleware(request: NextRequest) {
  if (isPublicApiPath(request.nextUrl.pathname) || isPublicTrilhoPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  // app_metadata is set only by the service role when the integration creates the account.
  if (user?.app_metadata?.source === "trilho" && studentRedirectPath(pathname) === "redirect") {
    const { data: latest } = await supabase
      .from("assets")
      .select("id")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const target = latest?.id ? `/assets/${latest.id}` : "/trilho/expired";
    return NextResponse.redirect(new URL(target, request.url));
  }

  // The public marketing landing lives in /public/landing and is reachable to everyone.
  const isLanding = pathname === "/" || pathname.startsWith("/landing");

  if (user && (pathname === "/login" || pathname === "/" || pathname.startsWith("/landing"))) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Logged-out visitors land on the marketing page (served from /public/landing).
  if (!user && pathname === "/") {
    return NextResponse.redirect(new URL("/landing/index.html", request.url));
  }

  if (!user && !pathname.startsWith("/login") && !pathname.startsWith("/join") && !isLanding) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
