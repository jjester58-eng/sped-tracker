import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/student/login?error=oauth_failed`);

  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.redirect(`${origin}/student/login?error=auth_not_configured`);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
    },
  });

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) return NextResponse.redirect(`${origin}/student/login?error=oauth_failed`);

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.redirect(`${origin}/student/login?error=oauth_failed`);

  const { error: claimError } = await supabase.rpc("claim_student_account");
  if (claimError) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/student/login?error=student_record_not_linked`);
  }

  return NextResponse.redirect(`${origin}/course-selection`);
}
