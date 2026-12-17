---
name: verify-shiba
description: Check Shiba alignment using machine-readable geometry, pixel comparisons and grid captures. Personally walk through a Shiba flow on iPhone and iPad, inspect screenshots after each interaction and report visual and behavioral defects. Use for mobile UI verification, QA and regressions.
---

# Verify Shiba visually

You are the reviewer. Decide the next action from the current screenshot. Never
batch a journey, write a test for each request, or infer success from an exit code.
Use the requested flow, with [feature notes](features/README.md) as hints.

## Agent alignment checks

For app-wide shared-control discovery use `npm run --silent verify:components` in frontend.
For alignment and find-ux-issues work use the [alignment workflow](alignment.md).
The repeatable fixture checks run independently of a manual journey. In a live
review use `align rooms`, `align friends`, `align filters`, `align composer` or
`align reply` on the matching visible screen for measured evidence without navigation.

## Launch

From frontend run `npm run verify:mobile -- iphone portrait` in a persistent
terminal (exec_command with tty true). Use write_stdin on that session for each
command with a trailing newline. Keep the session alive between screenshots.
Run the build once per revision. For another device on the same build use
`node scripts/verify-mobile.mjs ipad landscape`. Both models accept portrait or
landscape. Default to both devices, including both orientations for responsive work.
Do not rebuild dist during another preview. SHIBA_HEADED=1 shows the browser.

## Doctor

On a fresh checkout run `npm ci` and `npx playwright-core install webkit`.
Check the printed profile and open 001.png with view_image. Expect Rowan's Rooms
with Film club in the isolated local fixture. A login page or error means stop
and diagnose before driving. Each session owns its WebKit context and loopback
ports. SHIBA_VERIFY_URL can point to an authorized running app with a fresh
browser context and no fixture or injected login. Avoid sensitive data and live
writes without authorization. Never enter secrets into the terminal.

## Drive

1. Identify the goal and visible entry points. Inspect the full first frame.
2. Send ONE command. Use `tap 120 628` in full-image CSS pixels, `button Open Chat`
   by accessible name, or `text Join by invite` by exact visible text. Use `tree`
   to disambiguate. Tap a field before `type Mika`. Other commands include
   `press Backspace`, `scroll 200 340 250` (wheel approximation), `back`, `reload`.
3. Open the returned PNG before continuing. Inspect the outcome, text, focus,
   clipping, overlap, spacing, contrast, hit areas, scroll reachability and any
   browser errors. If content is loading, use `shot` for a fresh frame. Investigate
   unchanged screens, failed taps and missing controls. Do not force clicks.
4. For small changes inspect the printed -change.png first. This is a padded
   crop of changed pixels relative to the preceding frame. It can miss subtle
   changes. Use the full frame for coordinates, transitions, layout checks,
   suspicious crops and the final state. A diff cannot judge correctness.
5. Record observations with `note Cancel restored the room list`. Reproduce
   defects, check recovery and relevant cancel, back, empty and error paths.
   Confirm side effects by reopening the affected view when supported.

## Evidence and cleanup

Send `quit` to each session. Open the printed index.html or its numbered PNGs
under repo tmp. Report the device, exact steps, expected and observed outcome,
evidence links and unverified branches. Distinguish fixture gaps from app bugs.
WebKit emulation cannot prove native keyboard, safe-area or physical Safari behavior.
The local API is in memory and only implements some flows. It cannot prove real
delivery or persistence. The separate `npm run test:mobile` smoke suite is optional
and never replaces this review.
