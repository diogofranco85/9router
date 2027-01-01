"use client";

import { useNotificationStore } from "@/store/notificationStore";

const variants = {
  error: ["error", "border-l-red-500", "text-red-500"],
  success: ["check_circle", "border-l-emerald-500", "text-emerald-600 dark:text-emerald-400"],
  warning: ["warning", "border-l-amber-500", "text-amber-500"],
  info: ["info", "border-l-blue-500", "text-blue-500"],
};

export default function ToastRegion() {
  const notifications = useNotificationStore(state => state.notifications);
  const remove = useNotificationStore(state => state.removeNotification);

  return (
    <div className="lg-toast-region pointer-events-none fixed z-[10000] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {notifications.map(({ id, type, title, message, dismissible }) => {
        const [icon, border, color] = variants[type] || variants.info;
        return (
          <div key={id} role={type === "error" ? "alert" : "status"} aria-atomic="true"
            className={`lg-materialize pointer-events-auto flex items-start gap-3 rounded-lg border border-border border-l-4 ${border} bg-surface p-4 text-sm text-text-main shadow-lg`}>
            <span aria-hidden="true" className={`material-symbols-outlined ${color}`}>{icon}</span>
            <div className="min-w-0 flex-1 max-h-[20dvh] overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] leading-6">
              {title && <p className="font-semibold">{title}</p>}
              <p>{message}</p>
            </div>
            {dismissible && (
              <button type="button" aria-label="Dismiss notification" onClick={() => remove(id)} className="-m-2 flex rounded p-2 hover:bg-surface-2">
                <span aria-hidden="true" className="material-symbols-outlined">close</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
