export async function logoutAndRedirect() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Local cookies may already be gone; still leave the dashboard.
  }
  window.location.assign("/login");
}
