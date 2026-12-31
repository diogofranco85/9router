export function oidcCallbackErrorCode(error) {
  if (error?.code === "oidc_email_required") return "oidc_email_required";
  if (error?.code === "oidc_user_not_allowed") return "oidc_user_not_allowed";
  return "oidc_callback_failed";
}
