import { NextResponse } from "next/server";
import { getSettings, countUsers } from "@/lib/localDb";
import { isBifrostIssuer, isBifrostOnlyAuth, isOidcLoginConfigured, readBifrostEnvConfig } from "@/lib/auth/oidc";
import { pickBifrostOrgSlug } from "@/lib/auth/bifrost";
import { isSamlConfigured } from "@/lib/auth/saml.js";
import { getAccessSession, isEnvPasswordBlocked } from "@/lib/auth/accessControl";

export async function GET() {
  try {
    const settings = await getSettings();
    const session = await getAccessSession();
    const envBifrost = readBifrostEnvConfig();
    const bifrostOnly = isBifrostOnlyAuth(settings);
    const orgSlug = pickBifrostOrgSlug(envBifrost?.issuerUrl || settings.oidcIssuerUrl || "");
    const requireLogin = bifrostOnly ? true : settings.requireLogin !== false;
    const authMode = bifrostOnly ? "oidc" : (settings.authMode || "password");
    const ssoType = bifrostOnly ? "oidc" : (settings.ssoType || "oidc");
    const oidcConfigured = bifrostOnly || isOidcLoginConfigured(settings);
    const bifrostLogin = bifrostOnly || !!(
      (envBifrost && isBifrostIssuer(envBifrost.issuerUrl)) ||
      (settings.oidcIssuerUrl && isBifrostIssuer(settings.oidcIssuerUrl))
    );
    const oidcLoginLabel = (
      (bifrostOnly && (envBifrost?.loginLabel || "Entrar com Bifrost")) ||
      settings.oidcLoginLabel ||
      "Sign in with OIDC"
    ).trim();
    const accessControlEnabled = settings.accessControlEnabled === true;
    const userCount = accessControlEnabled ? await countUsers() : 0;
    const envPasswordBlocked = await isEnvPasswordBlocked();

    let displayName = "Password user";
    let loginMethod = "Password";
    if (session?.userId) {
      displayName = session.name || session.email || "User";
      loginMethod = session?.oidc ? "Bifrost" : "User";
    } else if (session?.oidc) {
      displayName = session.name || session.email || "OIDC user";
      loginMethod = "OIDC";
    } else if (session?.saml) {
      displayName = session.name || session.email || "SAML user";
      loginMethod = "SAML";
    } else if (session?.isLegacyAdmin) {
      displayName = "Admin";
      loginMethod = "Password";
    }

    return NextResponse.json({
      requireLogin,
      authMode,
      ssoType,
      oidcConfigured,
      bifrostLogin,
      bifrostOnly,
      oidcLoginLabel: oidcLoginLabel || "Sign in with OIDC",
      samlConfigured: isSamlConfigured(settings),
      samlLoginLabel: (settings.samlLoginLabel || "Sign in with SAML SSO").trim() || "Sign in with SAML SSO",
      hasPassword: !!settings.password,
      accessControlEnabled,
      blockEnvPassword: settings.blockEnvPassword === true,
      envPasswordBlocked,
      userCount,
      displayName,
      avatarUrl: session?.avatarUrl || null,
      loginMethod,
      authenticated: !!session,
      mustChangePassword: session?.mustChangePassword === true,
      permissions: session?.permissions || null,
      isLegacyAdmin: session?.isLegacyAdmin === true,
      isAdmin: session?.isAdmin === true,
      userId: session?.userId || null,
      email: session?.email || null,
      tenantId: session?.tenantId || null,
      tenantSlug: session?.tenantSlug || null,
      orgSlug,
      oidcName: session?.name && session?.oidc ? session.name : null,
      oidcEmail: session?.email && session?.oidc ? session.email : null,
      oidcLogin: !!session?.oidc,
      samlName: session?.name && session?.saml ? session.name : null,
      samlEmail: session?.email && session?.saml ? session.email : null,
      samlLogin: !!session?.saml,
    });
  } catch {
    return NextResponse.json({
      requireLogin: true,
      authMode: "password",
      ssoType: "oidc",
      oidcConfigured: false,
      bifrostLogin: false,
      bifrostOnly: false,
      oidcLoginLabel: "Sign in with OIDC",
      samlConfigured: false,
      samlLoginLabel: "Sign in with SAML SSO",
      hasPassword: false,
      accessControlEnabled: false,
      blockEnvPassword: false,
      envPasswordBlocked: false,
      userCount: 0,
      displayName: "Password user",
      avatarUrl: null,
      loginMethod: "Password",
      authenticated: false,
      mustChangePassword: false,
      permissions: null,
      isLegacyAdmin: false,
      isAdmin: false,
      userId: null,
      email: null,
      tenantId: null,
      tenantSlug: null,
      orgSlug: null,
      oidcName: null,
      oidcEmail: null,
      oidcLogin: false,
      samlName: null,
      samlEmail: null,
      samlLogin: false,
    });
  }
}
