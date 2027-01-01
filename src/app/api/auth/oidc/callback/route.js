import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  BIFROST_COOKIE_NAMES,
  exchangeOidcCode,
  fetchOidcDiscovery,
  fetchOidcUserInfo,
  getOidcRedirectUri,
  getOidcRuntimeConfig,
  getPublicOrigin,
  isBifrostIssuer,
  pickOidcAvatarUrl,
  pickOidcDisplayName,
  pickOidcEmail,
  revokeOidcToken,
  verifyOidcAccessToken,
  verifyOidcIdToken,
} from "@/lib/auth/oidc";
import { setDashboardAuthCookie, shouldUseSecureCookie } from "@/lib/auth/dashboardSession";
import { getSettings, getUserByEmail } from "@/lib/localDb";
import { permissionsFromUser } from "@/lib/auth/accessControl";
import { ensureBifrostLocalUser } from "@/lib/auth/bifrostUsers";
import { destinationForBifrostPermissions, isBifrostOnlyAuth } from "@/lib/auth/bifrost";
import { oidcCallbackErrorCode } from "@/lib/auth/oidcCallbackError";

function clearOidcCookies(cookieStore) {
  cookieStore.delete("oidc_state");
  cookieStore.delete("oidc_nonce");
  cookieStore.delete("oidc_code_verifier");
}

function tokenCookieOptions(request, maxAge) {
  return {
    httpOnly: true,
    secure: shouldUseSecureCookie(request),
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

export async function GET(request) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  if (error) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error)}`, getPublicOrigin(request)));
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return NextResponse.redirect(new URL("/login?error=oidc_missing_code", getPublicOrigin(request)));
  }

  const cookieStore = await cookies();
  const storedState = cookieStore.get("oidc_state")?.value;
  const storedNonce = cookieStore.get("oidc_nonce")?.value;
  const codeVerifier = cookieStore.get("oidc_code_verifier")?.value;

  if (!storedState || !storedNonce || !codeVerifier || storedState !== state) {
    clearOidcCookies(cookieStore);
    return NextResponse.redirect(new URL("/login?error=oidc_invalid_state", getPublicOrigin(request)));
  }

  try {
    const config = await getOidcRuntimeConfig();
    if (!config) {
      clearOidcCookies(cookieStore);
      return NextResponse.redirect(new URL("/login?error=oidc_not_configured", getPublicOrigin(request)));
    }

    const discovery = await fetchOidcDiscovery(config.issuerUrl);
    const redirectUri = getOidcRedirectUri(request, config);
    const tokenData = await exchangeOidcCode({
      issuerUrl: config.issuerUrl,
      tokenEndpoint: discovery.token_endpoint,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      code,
      redirectUri,
      codeVerifier,
    });

    if (!tokenData.id_token) {
      throw new Error("OIDC provider did not return an id_token");
    }

    const payload = await verifyOidcIdToken({
      idToken: tokenData.id_token,
      issuer: discovery.issuer,
      audience: config.clientId,
      jwksUri: discovery.jwks_uri,
      nonce: storedNonce,
      algorithms: isBifrostIssuer(config.issuerUrl) ? ["RS256"] : undefined,
    });

    let profile = payload;
    if (isBifrostIssuer(config.issuerUrl)) {
      if (!tokenData.access_token) {
        throw new Error("Bifrost did not return an access_token");
      }
      const accessPayload = await verifyOidcAccessToken({
        accessToken: tokenData.access_token,
        issuer: discovery.issuer,
        audience: config.clientId,
        jwksUri: discovery.jwks_uri,
      });
      const userinfo = await fetchOidcUserInfo({
        issuerUrl: config.issuerUrl,
        userinfoEndpoint: discovery.userinfo_endpoint,
        accessToken: tokenData.access_token,
      });
      profile = {
        ...payload,
        ...accessPayload,
        ...userinfo,
        roles: userinfo?.roles ?? accessPayload?.roles ?? payload?.roles,
        permissions: userinfo?.permissions ?? accessPayload?.permissions ?? payload?.permissions,
      };
    }

    const email = pickOidcEmail(profile);
    const name = pickOidcDisplayName(profile);
    const avatarUrl = pickOidcAvatarUrl(profile);
    const settings = await getSettings();

    clearOidcCookies(cookieStore);

    if (isBifrostOnlyAuth(settings) || isBifrostIssuer(config.issuerUrl)) {
      let localUser;
      try {
        localUser = await ensureBifrostLocalUser({ email, name, profile });
      } catch (error) {
        await Promise.all([
          revokeOidcToken({
            issuerUrl: config.issuerUrl,
            revocationEndpoint: discovery.revocation_endpoint,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            token: tokenData.refresh_token,
          }),
          revokeOidcToken({
            issuerUrl: config.issuerUrl,
            revocationEndpoint: discovery.revocation_endpoint,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            token: tokenData.access_token,
          }),
        ]);
        console.error("Bifrost local user sync failed:", error?.code || "", error?.message || error);
        const code = oidcCallbackErrorCode(error);
        return NextResponse.redirect(new URL(`/login?error=${code}`, getPublicOrigin(request)));
      }

      await setDashboardAuthCookie(cookieStore, request, {
        oidc: true,
        userId: localUser.user.id,
        email: localUser.user.email,
        mustChangePassword: false,
        permissions: localUser.permissions,
        oidcSub: profile.sub || null,
        oidcEmail: email || localUser.user.email,
        oidcName: name || localUser.user.name,
        oidcAvatar: avatarUrl,
        oidcTenantId: localUser.user.tenantId || localUser.tenant?.tenantId || null,
        oidcTenantSlug: localUser.user.tenantSlug || localUser.tenant?.tenantSlug || null,
      });

      if (tokenData.id_token) {
        cookieStore.set(BIFROST_COOKIE_NAMES.idToken, tokenData.id_token, tokenCookieOptions(request, 60 * 60));
      }
      if (tokenData.refresh_token) {
        cookieStore.set(BIFROST_COOKIE_NAMES.refreshToken, tokenData.refresh_token, tokenCookieOptions(request, 7 * 24 * 60 * 60));
      }

      const dest = destinationForBifrostPermissions(localUser.permissions);
      return NextResponse.redirect(new URL(dest, getPublicOrigin(request)));
    }

    if (settings.accessControlEnabled === true) {
      const user = email ? await getUserByEmail(email) : null;
      if (!user || user.isBlocked) {
        return NextResponse.redirect(new URL("/login?error=oidc_user_not_allowed", getPublicOrigin(request)));
      }
      await setDashboardAuthCookie(cookieStore, request, {
        oidc: true,
        userId: user.id,
        email: user.email,
        mustChangePassword: user.mustChangePassword === true,
        permissions: permissionsFromUser(user),
        oidcSub: profile.sub || null,
        oidcEmail: email || user.email,
        oidcName: name || user.name,
        oidcAvatar: avatarUrl,
      });
    } else {
      await setDashboardAuthCookie(cookieStore, request, {
        oidc: true,
        isLegacyAdmin: true,
        oidcSub: profile.sub || null,
        oidcEmail: email || null,
        oidcName: name,
        oidcAvatar: avatarUrl,
        permissions: { dashboard: true, chat: true, api: true },
      });
    }

    return NextResponse.redirect(new URL("/dashboard", getPublicOrigin(request)));
  } catch {
    clearOidcCookies(cookieStore);
    return NextResponse.redirect(new URL("/login?error=oidc_callback_failed", getPublicOrigin(request)));
  }
}
