"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationsStreamUrl,
  type Notification,
} from "@/lib/api/notifications";

interface MediaProcessedEvent {
  tripId: string;
  mediaId: string;
}

type MediaProcessedListener = (event: MediaProcessedEvent) => void;

interface NotificationsContextValue {
  subscribeMediaProcessed: (listener: MediaProcessedListener) => () => void;
  items: Notification[];
  unreadCount: number;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const mediaListeners = useRef(new Set<MediaProcessedListener>());
  const subscribeMediaProcessed = useCallback((listener: MediaProcessedListener) => {
    mediaListeners.current.add(listener);
    return () => { mediaListeners.current.delete(listener); };
  }, []);
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    const [list, unread] = await Promise.all([listNotifications(), getUnreadCount()]);
    setItems(list.items);
    setUnreadCount(unread.count);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial notifications fetch on mount, not derived state
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const source = new EventSource(notificationsStreamUrl(), { withCredentials: true });

    source.addEventListener("notification", (event) => {
      const notification = JSON.parse((event as MessageEvent).data) as Notification;
      setItems((prev) => {
        if (prev.some((item) => item.id === notification.id)) return prev;
        return [notification, ...prev];
      });
      setUnreadCount((prev) => prev + 1);
    });

    source.addEventListener("media-processed", (event) => {
      let data: MediaProcessedEvent;
      try {
        data = JSON.parse((event as MessageEvent).data);
        if (!data || typeof data.tripId !== "string" || typeof data.mediaId !== "string") return;
      } catch {
        return;
      }
      for (const listener of mediaListeners.current) listener(data);
    });

    source.onopen = () => {
      void refresh();
    };

    return () => {
      source.close();
    };
  }, [refresh]);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [refresh]);

  async function markRead(id: string) {
    let wasUnread = false;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id && !item.readAt) {
          wasUnread = true;
          return { ...item, readAt: new Date().toISOString() };
        }
        return item;
      }),
    );
    if (!wasUnread) return;

    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await markNotificationRead(id);
    } catch {
      void refresh();
    }
  }

  async function markAllRead() {
    setItems((prev) =>
      prev.map((item) => (item.readAt ? item : { ...item, readAt: new Date().toISOString() })),
    );
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch {
      void refresh();
    }
  }

  return (
    <NotificationsContext.Provider value={{ items, unreadCount, markRead, markAllRead, subscribeMediaProcessed }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationsProvider");
  }
  return ctx;
}

/** Refresh only the current trip, coalescing nearby completions into one request. */
export function useMediaProcessed(tripId: string, onProcessed: () => void): void {
  const { subscribeMediaProcessed } = useNotifications();
  const callback = useRef(onProcessed);
  useEffect(() => {
    callback.current = onProcessed;
  }, [onProcessed]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeMediaProcessed((event) => {
      if (event.tripId !== tripId) return;
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), 1_500);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [tripId, subscribeMediaProcessed]);
}
