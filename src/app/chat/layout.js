import DashboardLayout from "@/shared/components/layouts/DashboardLayout";

export default function ChatLayout({ children }) {
  return (
    <DashboardLayout>
      <div className="chat-claude flex h-full min-h-0 w-full overflow-hidden border border-border bg-[var(--chat-bg)] text-[var(--chat-text)]">
        {children}
      </div>
    </DashboardLayout>
  );
}
