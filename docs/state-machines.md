# Shiba state transitions

Each feature owns its transitions. React Query owns request status where the request itself defines the lifecycle. Independent inputs like hover and keyboard focus can both pause a toast.

## Connections

| Owner | Transition rule |
| --- | --- |
| [Session](../frontend/src/features/auth/server/identity.server.ts) and [refresh endpoint](../internal/handler/auth_handler.go) | Renew once and retry identity once. Rejected credentials end the session. A lookup outage returns 503 and preserves the cookies. |
| [WebSocket client](../internal/ws/client.go) | A connection starts pending. Registration makes it online. A full reply queue starts disconnection once. Room broadcasts can drop a message without disconnecting. A closed client cannot send or register again. |
| [Hub](../internal/ws/hub.go) and [NATS](../internal/nats/publisher.go) | The first listener acquires all room topics or rolls back. Further listeners share them. Explicit unsubscribe and disconnect both release the last listener. Stopping the hub rejects late registrations and releases waiting senders. |

## Rooms and media

| Owner | Transition rule |
| --- | --- |
| [Membership](../internal/repository/chatroom_repo.go) | Plain leave rejects the owner. Reconciled leave requires a remaining admin to take ownership if the owner leaves. Promotion and demotion retain membership. Demotion revokes control. Leaving, kicking and banning end screening participation. If disconnection fails, the database transaction rolls back. |
| [Screening](../internal/service/call_service.go) | An absent call can be created. An active row without viewers is dormant and can be resumed by a host. A live call accepts viewers. Start joins the live call directly when the client requests an admission ID. Legacy Start returns a conflict. |
| [Browser slot](../internal/service/container_service.go) | A free slot permits launch. An occupied slot blocks it. A finished pod can be removed. During deletion, the call waits for a retry while the personal profile path can finish removing an already terminal pod. |
| [Subscription](../frontend/src/features/rooms/live-api-events.server.ts) | Connecting → subscribing → live. Only a matching acknowledgement opens the stream. Cancellation, failure, expiry and room deletion end it once. |
| [History refresh](../frontend/src/features/rooms/chat/room-chat.ts) | Idle → queued → idle. Closing or deleting the room prevents a queued refresh from firing. |
| [Lounge navigation](../frontend/src/features/lounge/navigation.ts) | Sheets can cover a search. Choosing a conversation clears both. Leaving a room URL preserves the newly selected conversation. |
| [Chat session](../frontend/src/features/rooms/chat/room-chat.ts) | Overlapping Lounge and screening views share a session. Only the last view to close detaches it. Attached sessions poll until connected and resume polling on disconnect. Detaching preserves pending work. Deletion aborts uploads, clears the draft and ignores late results. |
| [Attachments](../frontend/src/application/lounge/aqua/live-chat.tsx) | Invalid picks have no file. Upload failure keeps the file for retry even when another chat is open. Success appends the image to the draft. |
| [Mentions](../frontend/src/features/rooms/chat/mention-picker.tsx) | A collapsed caret starts tracking. Selection changes reset the highlighted option. Escape and insertion dismiss it. |
| [Invitation](../frontend/src/routes/join.$code.tsx) | The join mutation stays pending through navigation and exposes retryable failures. |
| [Media devices](../frontend/src/features/rooms/media/browser-call.ts) | Each device can be enabling, disabling or idle. Repeated toggles during a change are ignored. Leaving clears pending operations. Late events from the old room are ignored. |
| [Leave call](../frontend/src/features/rooms/media/browser-call.ts) | Leave stops local capture and resets the call immediately, even offline. A new admission to the same room waits for best-effort server cleanup or the ten-second local deadline. After that deadline a late grant cannot send Leave. |
| [Call admission](../internal/handler/call_handler.go) and [last departure](../internal/repository/call_repo.go) | Each opted-in Start or Join issues a fresh admission ID. A delayed Leave with a missing or older ID cannot remove that admission. Two legacy tabs still share one participant. The last departure and a concurrent join take turns locking the call before deciding whether to end it. |
| [Keyboard lock](../frontend/src/features/browser/use-control-pad.ts) | Fullscreen focus requests the Escape key. Rejection allows retry. Blur releases the lock and invalidates the outstanding request. |
| [Friend directory](../frontend/src/features/lounge/management.tsx) | Two characters start a debounce. Only the current query can become ready. Changing the query clears the pending unfriend confirmation. |
| [Sheets and replies](../frontend/src/application/lounge/aqua/reveal.tsx) | A visible panel retains its content during exit. Completion hides only that exit, so reopening wins. |
| [Screening frame](../frontend/src/application/lounge/aqua/frame.tsx) and [camera dock](../frontend/src/application/lounge/camera-dock.tsx) | Preview readiness gates the lobby-to-screening transition. The dock stays mounted during exit and ignores stale completion after reopening. |
| [Camera layout](../frontend/src/application/lounge/camera-dock.tsx) | The camera overlay reads the display bounds. Showing, hiding, moving or resizing the overlay or its controls must never move or resize Lounge, the desktop workspace or the floating chat. |

## Desktop

| Owner | Transition rule |
| --- | --- |
| [Account](../frontend/src/application/service/account-state.ts) | Editing → confirming → saving carries the destination tab. Stay retains edits, discard removes them and a failed save returns to editing. Image decoding and signing out exclude saving. |
| [Power](../frontend/src/application/service/service.tsx) and [carriage](../frontend/src/application/service/carriage.ts) | Power selects off, on or startup. The carriage opens or closes independently and can reverse before settling. |
| [Wallpaper](../frontend/src/application/service/wallpaper-upload.ts) | Reading precedes decoding. A new choice aborts the old reader or invalidates its decode. Only the current upload can apply a wallpaper or report an error. |
| [Read receipts](../frontend/src/features/desktop/use-notifications.ts) | Each message stays pending through marking and refresh. Switching conversations preserves other in-flight receipts. |
| [Command line](../frontend/src/application/command-line.ts) | Recall retains the original draft until returning to the end of history. Editing or completing leaves recall. |
| [Action bar](../frontend/src/features/desktop/action-bar.tsx) and [notifications](../frontend/src/features/desktop/notification-drawer.tsx) | Closing remembers the panel. Toasts appear only while closed. Dismiss and restore run one at a time. |
| [Latch](../frontend/src/features/desktop/extended-glyph-screen.tsx), [dial](../frontend/src/application/service/rig.tsx) and [window](../frontend/src/components/ui/window-geometry.ts) | Movement thresholds distinguish a press from a drag. A maximized window waits for drag intent before restoring. |
| [Tooltip](../frontend/src/components/ui/os-tooltip.tsx) and [copy button](../frontend/src/components/ui/copy-code-button.tsx) | Tooltips retain their target while retracting. Copy feedback belongs to the copied value and expires after success. |

[Connection tests](../internal/ws/lifecycle_test.go), [media tests](../frontend/test/browser-call.test.mjs), [frontend transition tests](../frontend/test/state-transitions.test.mjs) and [Go lifecycle tests](../internal/service/lifecycle_test.go) exercise the main guards and recovery paths.

[Session tests](../frontend/test/auth-session.test.mjs) and [refresh tests](../internal/handler/auth_refresh_test.go) cover renewal and outages. [Removal tests](../internal/service/screening_removal_test.go) cover rollback and retry. [Chat tests](../frontend/test/chat-session.test.mjs) cover detachment and deletion during pending work.

[Leave tests](../frontend/test/browser-leave.test.mjs) cover offline cleanup and rejoining. [Replacement tests](../internal/handler/browser_lifecycle_test.go) and [last-departure tests](../internal/repository/closing_test.go) cover stale grants and concurrent joins. [Control pad tests](../frontend/test/browser/control-pad.test.mjs) check Lounge bounds during calls. [Call navigation tests](../frontend/test/browser/call-navigation.test.mjs) check that changing chats keeps the call active. [Room event tests](../frontend/test/room-events.test.mjs) cover both view closing orders.
