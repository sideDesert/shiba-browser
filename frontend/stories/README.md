# Shiba II Storybook

From `frontend`, run `npm run storybook` and open http://127.0.0.1:6006.

| Area | Start with a whole screen | Explore assemblies | Inspect nested parts |
| --- | --- | --- | --- |
| Lounge | Screen → Overview, Room link → Live Application | Chat, Management, Screening, Sheets | Navigation, draft controls, camera tiles, call buttons |
| Settings | Screen → Settings | Navigation → Rig Active, Appearance, Account, System | Controls, Hardware |
| Radio | Screen → Receiver | Receiver → Directory, Playing, Error | Parts, individual dial keys, Hold For Volume |
| Desktop | Shell → Console | Display, Live Notification Drawer | Shared, launcher artwork and window controls |

The room-link story uses the application router in memory. The interactive Lounge preview uses local rooms, contacts, message history and simulated devices. Media track tests check attachment, replacement and cleanup with test doubles. No live account, peer or streaming service is required. Use `npm run storybook:radio` for the private Radio catalog.

## Browser checks

With Storybook running and the Playwright Chromium binary available, use a second terminal.

```sh
npm run test:stories
MOBILE=1 npm run test:stories
npm run test:stories -- lounge-screen-- radio-receiver--
STORYBOOK_URL=http://127.0.0.1:6149 REPORT=stories.json JOBS=3 npm run test:stories
```

The runner reads the story index, opens each matching story in a fresh page, waits for Storybook to finish and fails on render errors, failed play functions, uncaught exceptions, empty roots or horizontal document overflow. Filters match any supplied story ID fragment. Desktop uses 1280 × 800. Mobile uses 390 × 844 with touch and reduced motion. Chromium is muted. The optional report records the story ID, whether the play phase ran and any errors. Visual-only stories receive the same render checks.
