import { redirect } from "next/navigation";
import { getAccessSession } from "@/lib/auth/accessControl";
import { canOpenAdminDashboard, canOpenWorkspace } from "@/lib/auth/adminAccess";
import { accountPathForAccess } from "@/shared/utils/appPaths";
import AccountPageClient from "./AccountPageClient";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = await getAccessSession();
  const dest = accountPathForAccess({
    isAdmin: canOpenAdminDashboard(session || {}),
    canWorkspace: canOpenWorkspace(session || {}),
  });
  if (dest !== "/account") redirect(dest);
  return <AccountPageClient />;
}
