import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

function roleDestination(role: string, platformAdmin: boolean) {
  if (platformAdmin) return "/platform-admin";
  if (role === "district_admin" || role === "school_admin") return "/admin";
  if (role === "scheduler") return "/master-schedule";\n  if (role === "counselor") return "/course-selection-admin";
  if (role === "case_manager") return "/case-manager";
  if (["teacher", "paraprofessional", "data_entry"].includes(role)) return "/teacher";
  if (role === "inclusion_support") return "/inclusion-support";
  return "/";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/login?error=oauth_failed`);

  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.redirect(`${origin}/login?error=auth_not_configured`);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) return NextResponse.redirect(`${origin}/login?error=oauth_failed`);

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.redirect(`${origin}/login?error=oauth_failed`);

  const [{ data: platformAdmin }, { data: admin }, { data: memberships, error: membershipError }] = await Promise.all([
    supabase.rpc("is_platform_admin"),
    supabase.rpc("is_admin"),
    supabase.from("user_memberships").select("role,school_id").eq("user_id", userData.user.id).eq("is_active", true),
  ]);

  if (membershipError || (platformAdmin !== true && admin !== true && !memberships?.length)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=access_not_assigned`);
  }

  const membership = (memberships || []).find((item: any) => item.school_id) || (memberships || [])[0];
  return NextResponse.redirect(`${origin}${roleDestination(membership?.role || "viewer", platformAdmin === true)}`);
}
