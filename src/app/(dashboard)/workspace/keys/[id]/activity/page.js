import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/accessControl";
import { getKeyActivity } from "@/lib/db/repos/keyActivity";
import Activity from "./Activity";

export const dynamic = "force-dynamic";

export default async function KeyActivityPage({ params, searchParams }) {
  const { session, error } = await requireSession();
  if (error) notFound();
  const { id } = await params;
  const period = Number((await searchParams).days);
  const days = [7, 30, 90].includes(period) ? period : 30;
  const activity = await getKeyActivity(session, id, days);
  if (!activity) notFound();
  return <Activity key={id} data={activity} />;
}
