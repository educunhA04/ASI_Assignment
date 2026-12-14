import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// The versioned integration API authenticates with an API key in the route
// handlers, not with a session. Nothing else is public.
export function isPublicApiPath(pathname: string): boolean {
  return pathname === "/api/v1" || pathname.startsWith("/api/v1/");
}

export async function middleware(request: NextRequest) {
  if (isPublicApiPath(request.nextUrl.pathname)) {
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
