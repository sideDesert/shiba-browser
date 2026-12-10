# Component playground

Run `npm run dev` from the frontend and open `/playground`. Use the component navigation to inspect the primary button, the resizable Window, Desktop, or Screening Room in either theme.

The playground is available only through the Vite development server.

Open **Desktop bars** to compare Menu Bar, Taskbar, and Spotlight on the same desktop. Press 1–3 or the arrow keys to switch. The URL keeps the selected variant.

Add a TSX file in `prototypes/` that exports a `title` string and a `Preview` React component. Its filename becomes the `component` search parameter.

## Testing a live screening room

Sign in to `/` in two separate browser profiles. From the Desktop, create a room in one profile and join with its invite code in the other. Open the chat drawer in both profiles and send a message each way. Live indicates an active backend subscription. Polling indicates fallback delivery.

The host starts the call, and the other member joins. Choose Share tab on one browser to publish video for the other. Use Stop sharing and Leave call to finish.

The frontend server reads `SHIBA_API_URL` and optionally `SHIBA_PUBLIC_LIVEKIT_URL` for browser-reachable LiveKit signaling. The SFU must also advertise a reachable RTC media path.
