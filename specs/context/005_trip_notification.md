Trip Memories — In-App Notifications (SSE)
1. Goal
Implement a persistent in-app notification system for Trip Memories using:
- Backend: Bun + Elysia
- Database: PostgreSQL with Drizzle ORM
- Delivery: Server-Sent Events (SSE)
- Frontend: React / Next.js
- Source of truth: PostgreSQL
SSE is used only to deliver new notifications to currently connected clients. Notifications must be persisted so users can retrieve them even if they were offline or disconnected.
2. Notification events
2.1 Member leaves a trip
Event type: trip_member_left
Recipients:
- Trip owner
- All remaining trip members
Exclude:
- The member who left
Suggested message:
Alex left the trip “Goa Getaway”.

2.2 Owner deletes a trip
Event type: trip_deleted
Recipients:
- All trip members except the owner who initiated deletion.
Suggested message:
Alex deleted the trip “Goa Getaway”.

Requirements:
- Capture recipient user IDs before deleting trip membership records.
- Create notification records and delete the trip in the same database transaction where possible.
- Notification records must survive trip deletion.
- Do not use a cascading foreign key from notifications to trips if it would delete historical notifications. Store tripId as a nullable or plain UUID reference, according to the chosen retention model.
- Revoke access to the deleted trip and its media according to the media-retention policy.
2.3 Owner removes a member
Event type: trip_member_removed
Recipients:
- The removed member
- Remaining trip members, including the owner
Suggested message:
Alex removed Sam from the trip “Goa Getaway”.

Requirements:
- Only the trip owner may remove a member.
- Remove membership and create notification records atomically.
- The removed member must lose access immediately after removal.
- Notification access must not grant access to trip content.
2.4 A member joins a trip
Event type: trip_member_joined
Recipients:
- Trip owner
- Existing trip members
Exclude:
- The user who just joined
Suggested message:
Sam joined the trip “Goa Getaway”.

Requirements:
- Only create notifications after the membership change succeeds.
- Avoid duplicate notifications on invite retries or duplicate join requests.
- Ensure only authorized users can join using a valid invite.
2.5 A member uploads media
Event type: trip_media_uploaded
Recipients:
- Other trip members, including the owner if they did not upload the media
Exclude:
- The uploader
Suggested message:
Sam uploaded 5 photos to “Goa Getaway”.

Requirements:
- Notify only after upload completion has been verified and the media records are persisted.
- Group a batch upload into one notification per recipient, rather than one notification per file.
- Include a media count and relevant trip identifiers in the payload. Do not put signed viewing URLs or secrets in notification payloads.
- Failed or incomplete uploads must not generate success notifications.
3. Notification data model
Create a notifications table using Drizzle. Suggested fields:
Field	Type / behavior	Purpose
id	UUID primary key	Unique notification
recipientUserId	UUID, required, FK to users	Recipient
actorUserId	UUID, nullable FK to users with ON DELETE SET NULL	User who caused the event
tripId	UUID, nullable, not cascading to trip deletion	Related trip identifier retained for history
type	Varchar or PostgreSQL enum	Notification event type
payload	JSONB, required, default {}	Minimal rendering metadata
readAt	Timestamp with time zone, nullable	Null means unread
createdAt	Timestamp with time zone, required, default now	Creation time


Suggested indexes:
- (recipient_user_id, created_at DESC, id DESC) for pagination.
- (recipient_user_id, read_at) for unread queries.
Use the actual existing project naming conventions and schema types. Do not assume table or column names; inspect the current codebase first.
Payload guidance
Keep payloads small and explicit. Example:
{
  "tripName": "Goa Getaway",
  "actorDisplayName": "Sam",
  "mediaCount": 5,
  "mediaKind": "photo"
}
Treat payload data as display metadata only. Re-check authorization whenever the client navigates to a trip or media resource.
4. API endpoints
Use the existing API prefix and authentication conventions.
GET /notifications
Purpose:
- Return the authenticated user's notification history.
- Support cursor-based pagination.
- Return newest first.
- Enforce recipient scoping in the database query.
Example response shape:
{
  "items": [
    {
      "id": "notification-uuid",
      "type": "trip_member_joined",
      "tripId": "trip-uuid",
      "payload": {
        "tripName": "Goa Getaway",
        "actorDisplayName": "Sam"
      },
      "readAt": null,
      "createdAt": "2026-10-18T12:00:00.000Z"
    }
  ],
  "nextCursor": null
}
GET /notifications/unread-count
Purpose:
- Return the authenticated user's unread count.
- Query using the authenticated recipient ID.
Example:
{ "count": 3 }
PATCH /notifications/:id/read
Purpose:
- Mark one notification as read.
- Update only when the notification belongs to the authenticated user.
- Prefer idempotent behavior.
PATCH /notifications/read-all
Purpose:
- Mark all notifications belonging to the authenticated user as read.
GET /notifications/stream
Purpose:
- Authenticate the connection and stream notification events using SSE.
- Use Content-Type: text/event-stream, Cache-Control: no-cache, no-transform, and disable proxy buffering where supported.
- Send an initial connection/ready event if useful.
- Send periodic SSE comment heartbeats to keep the connection alive.
- Clean up listeners and connection state when the client disconnects.
Example event:
id: notification-uuid
event: notification
data: {"id":"notification-uuid","type":"trip_member_joined","tripId":"trip-uuid","payload":{"tripName":"Goa Getaway"},"createdAt":"2026-10-18T12:00:00.000Z"}

SSE is one-way. Read-state changes still use ordinary HTTP endpoints.
5. SSE delivery architecture
Implement a small notification delivery service rather than embedding SSE logic into trip routes.
Suggested responsibilities:
1. createNotifications(...): persist notification records.
2. publishNotification(...): deliver a committed notification to connected sessions for its recipient.
3. subscribeToNotifications(userId, connection): register an authenticated SSE connection.
4. unsubscribeFromNotifications(...): remove disconnected connections and clean up resources.
Single-instance initial deployment
For one backend process, an in-memory map keyed by recipientUserId can track open SSE connections.
Important:
- A user may have multiple tabs or devices; support multiple connections per user.
- Remove closed connections and empty map entries.
- Do not treat the in-memory map as notification storage.
- Persist the notification before attempting delivery.
Multiple backend instances
In-memory connection registries do not reach clients connected to other instances. If scaling to multiple instances, introduce shared event distribution, such as Redis Pub/Sub or a PostgreSQL-backed outbox with a dispatcher.
For reliable delivery, consider a transactional outbox:
- Insert notification and outbox event in the same database transaction.
- A worker dispatches committed events.
- Delivery is best-effort and may be repeated; frontend updates should be idempotent by notification ID.
Do not add Redis solely for the first single-instance version unless the deployment requires it.
6. Event creation and transaction rules
- Create notifications only after the underlying action is authorized.
- Persist notification records in the same transaction as the relevant database mutation whenever possible.
- Do not publish SSE events before the transaction commits.
- For post-upload events, first verify R2 objects and persist completed media records; then create notifications.
- For batch media uploads, create one notification per recipient for the batch.
- Use stable event IDs and make client processing idempotent.
- Prevent duplicate membership notifications when the same invite/join action is retried.
- Use a consistent recipient-selection helper for each event type.
- If a trip is deleted, capture its members and name before deleting it.
7. Frontend requirements
Build a notification bell and notification panel.
Required behavior:
- Show unread count.
- Open a panel/list of recent notifications.
- Display a useful message for each event type.
- Mark one notification as read.
- Mark all as read.
- Navigate to the related trip only if it still exists and the user is still authorized.
- Handle deleted trips gracefully; the notification should remain readable without linking to inaccessible content.
- Fetch existing notifications and unread count on initial page load.
- Open one SSE connection for the authenticated app session, rather than creating a connection per component render.
- Update the list and unread count when an SSE event arrives.
- Deduplicate notifications by ID.
- Reconnect after disconnects and refresh persisted notifications on reconnect or when the tab becomes visible.
- Close the connection on logout and clean up event listeners.
Use native EventSource where compatible with the app's cookie-based authentication. If the stream is cross-origin, configure CORS and credentials correctly. Do not put access tokens in query parameters. If the app relies on bearer-token-only authentication, choose a secure SSE-compatible approach rather than exposing tokens in URLs.
8. Security and privacy
- Authenticate SSE connections and all notification APIs.
- Scope every read/update query to the authenticated recipient.
- Validate permissions before trip mutations.
- A notification is not authorization to access a trip or media object.
- Do not include signed R2 URLs, secrets, access tokens, or sensitive personal data in payloads.
- Enforce payload size and allowed event types.
- Avoid leaking removed/deleted trip content after access has been revoked.
- Rate-limit or otherwise protect endpoints where appropriate.
9. Testing checklist
Membership
- Owner and existing members receive join notifications; joining user does not.
- Owner and remaining members receive leave notifications; leaving user does not.
- Removed member and remaining members receive removal notifications.
- Unauthorized users cannot remove members or delete trips.
- Duplicate join/retry does not create duplicate notifications.
Trip deletion
- Members are captured before membership rows are deleted.
- Notifications persist after trip deletion.
- Deleted trip notifications do not grant access to deleted trip data.
- Transaction failure does not leave partial deletion/notification state.
Media
- Verified successful batch upload creates one notification per recipient.
- Uploader is excluded.
- Failed, oversized, or incomplete uploads do not generate success notifications.
- Batch count and media kind are correct.
SSE and APIs
- Only the authenticated user receives their notifications.
- Multiple tabs for one user receive events.
- Disconnected clients are cleaned up.
- Offline users see persisted notifications after reconnecting.
- Read/unread counts stay consistent.
- Duplicate SSE events do not duplicate frontend items.
- Pagination is stable and does not skip notifications.
10. Implementation order
1. Inspect the existing schema, auth middleware, route layout, transaction patterns, and frontend structure.
2. Add the notification schema and migration.
3. Implement notification creation, recipient selection, listing, unread count, and read-state services.
4. Implement the authenticated SSE endpoint and connection lifecycle.
5. Integrate trip join, leave, member removal, and deletion.
6. Integrate verified media upload completion and batch notifications.
7. Build the frontend notification bell and panel.
8. Add tests and verify reconnect/offline behavior.
11. Scope boundaries
For the initial version:
- In-app notifications only; no email or push notifications.
- SSE only; no WebSockets.
- PostgreSQL remains the source of truth.
- Start with an in-memory connection registry if the backend is a single instance.
- Do not introduce Redis or a job queue unless needed for deployment scale or reliable asynchronous delivery.
- Follow existing code conventions and preserve current trip, invite, and upload behavior.
Definition of done
The feature is complete when all five event types work, notifications are persisted, connected users receive SSE events, offline users can retrieve missed notifications, unread/read state works, authorization is enforced, and tests cover the key success and failure cases.
### Media processing events on the shared stream

After media derivatives are saved with `processingStatus: ready`, the worker calls
`publishMediaProcessed(uploaderUserId, { tripId, mediaId })`. This reuses the
in-memory notification queues for every connected tab belonging to the uploader.
The controller emits `event: media-processed` with JSON `{ tripId, mediaId }`;
it does not create a persisted notification or change the unread count.

The web notification provider owns the existing EventSource and a subscriber set.
`useMediaProcessed(tripId, callback)` filters events by trip and debounces callbacks
for 1.5 seconds. The media section increments its refresh key to fetch updated
thumbnail and preview URLs. Unmounting or switching trips removes the subscription
and cancels its pending timer.

Limits: delivery requires the worker and SSE connection to share one API process.
There is no replay or buffering for disconnected clients, and other trip members
are not recipients. A fresh page load reads current media from the database.
Serial processing with completions more than 1.5 seconds apart still causes one
full-list fetch per completion; only completions within the debounce window combine.
