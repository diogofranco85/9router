import { redirect } from "next/navigation";

export default function LegacyEndpointPage() {
  redirect("/workspace/keys");
}
