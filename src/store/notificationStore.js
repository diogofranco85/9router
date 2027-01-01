/**
 * Notification Store — Zustand-based global toast notification system.
 * Centralized feedback for dashboard actions.
 */

import { create } from "zustand";

let idCounter = 0;

export const useNotificationStore = create((set, get) => ({
  notifications: [],

  addNotification: (notification) => {
    const message = typeof notification.message === "string"
      ? notification.message
      : notification.message?.message;
    if (typeof message !== "string" || !message.trim()) return;
    const id = ++idCounter;
    const entry = {
      id,
      type: notification.type || "info",
      message,
      title: notification.title || null,
      duration: notification.duration ?? 5000,
      dismissible: notification.dismissible ?? true,
      createdAt: Date.now(),
    };

    set((s) => ({
      notifications: [...s.notifications.filter(n =>
        n.type !== entry.type || n.message !== message || n.title !== entry.title
      ), entry].slice(-3),
    }));

    // Auto-dismiss
    if (entry.duration > 0) {
      setTimeout(() => get().removeNotification(id), entry.duration);
    }

    return id;
  },

  removeNotification: (id) => {
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) }));
  },

  clearAll: () => set({ notifications: [] }),

  success: (message, title) => get().addNotification({ type: "success", message, title }),
  error: (message, title) => get().addNotification({ type: "error", message, title, duration: 8000 }),
  warning: (message, title) => get().addNotification({ type: "warning", message, title }),
  info: (message, title) => get().addNotification({ type: "info", message, title }),
}));

const { success, error, warning, info } = useNotificationStore.getState();
export const toast = { success, error, warning, info };
