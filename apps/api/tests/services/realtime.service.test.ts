import { describe, expect, it } from "bun:test";
import {
  publishMediaProcessed,
  subscribeToNotifications,
  unsubscribeFromNotifications,
} from "@/services/realtime.service";

describe("media-processed delivery", () => {
  it("delivers to every uploader tab, without reaching another user", async () => {
    const userId = crypto.randomUUID();
    const otherId = crypto.randomUUID();
    const first = subscribeToNotifications(userId);
    const second = subscribeToNotifications(userId);
    const other = subscribeToNotifications(otherId);
    try {
      const waiting = first.next();
      const payload = { tripId: "trip", mediaId: "media" };
      publishMediaProcessed(userId, payload);
      expect(await waiting).toEqual({ kind: "media-processed", ...payload });
      expect(await second.next()).toEqual({ kind: "media-processed", ...payload });
      other.push({ kind: "heartbeat" });
      expect(await other.next()).toEqual({ kind: "heartbeat" });
    } finally {
      unsubscribeFromNotifications(userId, first);
      unsubscribeFromNotifications(userId, second);
      unsubscribeFromNotifications(otherId, other);
    }
  });

  it("ignores disconnected tabs while continuing delivery to an open tab", async () => {
    const userId = crypto.randomUUID();
    const closed = subscribeToNotifications(userId);
    const open = subscribeToNotifications(userId);
    const waiting = closed.next();
    unsubscribeFromNotifications(userId, closed);
    expect(await waiting).toBeNull();
    try {
      const payload = { tripId: "trip", mediaId: "media" };
      publishMediaProcessed(userId, payload);
      expect(await open.next()).toEqual({ kind: "media-processed", ...payload });
      expect(await closed.next()).toBeNull();
    } finally {
      unsubscribeFromNotifications(userId, open);
    }
    expect(() => publishMediaProcessed(userId, { tripId: "trip", mediaId: "late" })).not.toThrow();
  });
});
