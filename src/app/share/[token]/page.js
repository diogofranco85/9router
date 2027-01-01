import ShareChatView from "./ShareChatView";

export const metadata = {
  title: "Chat",
  robots: { index: false, follow: false },
};

export default async function SharedChatPage({ params }) {
  const { token } = await params;
  return <ShareChatView token={token} />;
}
