import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clearDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { BIFROST_COOKIE_NAMES } from "@/lib/auth/oidc";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function clearLocalOidcCookies(cookieStore) {
  cookieStore.delete(BIFROST_COOKIE_NAMES.idToken);
  cookieStore.delete(BIFROST_COOKIE_NAMES.refreshToken);
  cookieStore.delete("oidc_state");
  cookieStore.delete("oidc_nonce");
  cookieStore.delete("oidc_code_verifier");
}

export async function POST() {
  const cookieStore = await cookies();

  try {
    await clearDashboardAuthCookie(cookieStore);
  } catch {
    return NextResponse.json({ error: "Unable to sign out. Please retry." }, { status: 503, headers: NO_STORE_HEADERS });
  }

  // Keep the Bifrost SSO session. Only drop the tokens stored on this app.
  clearLocalOidcCookies(cookieStore);
  return NextResponse.json({ success: true, logoutUrl: "/login" }, { headers: NO_STORE_HEADERS });
}
