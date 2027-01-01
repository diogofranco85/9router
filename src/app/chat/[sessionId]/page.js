import ChatPageClient from "../ChatPageClient";

export const metadata = {
  title: "Chat · 9Router",
};

export default async function ChatSessionPage({ params }) {
  const { sessionId } = await params;
  return <ChatPageClient sessionIdFromRoute={sessionId} />;
}
