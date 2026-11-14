import type { NotificationRow } from "@/types";

type QueueMessage =
  | { kind: "notification"; notification: NotificationRow }
  | { kind: "media-processed"; tripId: string; mediaId: string }
  | { kind: "heartbeat" };

export class NotificationQueue {
  private buffer: QueueMessage[] = [];
  private waiting: Array<(message: QueueMessage | null) => void> = [];
  private closed = false;

  push(message: QueueMessage): void {
    if (this.closed) return;
    const waiter = this.waiting.shift();
    if (waiter) {
      waiter(message);
    } else {
      this.buffer.push(message);
    }
  }

  async next(): Promise<QueueMessage | null> {
    if (this.closed) return null;
    const buffered = this.buffer.shift();
    if (buffered) return buffered;
    return new Promise((resolve) => {
      this.waiting.push(resolve);
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const waiter of this.waiting.splice(0)) {
      waiter(null);
    }
  }
}

const connections = new Map<string, Set<NotificationQueue>>();

/** Best-effort delivery within this process; the database remains authoritative. */
export function publishMediaProcessed(
  recipientUserId: string,
  media: { tripId: string; mediaId: string },
): void {
  const queues = connections.get(recipientUserId);
  if (!queues) return;
  for (const queue of queues) {
    queue.push({ kind: "media-processed", ...media });
  }
}

export function subscribeToNotifications(userId: string): NotificationQueue {
  const queue = new NotificationQueue();
  const existing = connections.get(userId);
  if (existing) {
    existing.add(queue);
  } else {
    connections.set(userId, new Set([queue]));
  }
  return queue;
}

export function unsubscribeFromNotifications(userId: string, queue: NotificationQueue): void {
  queue.close();
  const existing = connections.get(userId);
  if (!existing) return;
  existing.delete(queue);
  if (existing.size === 0) {
    connections.delete(userId);
  }
}

export function publishNotification(recipientUserId: string, notification: NotificationRow): void {
  const queues = connections.get(recipientUserId);
  if (!queues) return;
  for (const queue of queues) {
    queue.push({ kind: "notification", notification });
  }
}
