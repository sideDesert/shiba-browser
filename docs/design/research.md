# A behavior-driven design system for Shiba

Research and proposed migration. [Visual target](README.md). Paths below are relative to [frontend](../../frontend).

**Centralize the decisions a component owns. Give humans and AI one place to discover them.** A developer asking for a room creation dialog should find its real implementation, the interaction examples that protect it, and the screens affected by a change. A screenshot alone cannot tell them what happens when the network fails.

Here AI assists development and review. The shipped UI does not need a model. Product decisions, including behavior changes and visual approval, stay with people.

## What already exists

| Concern | Current owner | Work to reach the reference |
| --- | --- | --- |
| Color and typography | `src/styles.css`, `src/shared/theme/tokens/` | Map existing roles to ivory and espresso. Keep text, focus, destructive actions and selection distinguishable across both palettes. Add matching stripe wallpapers. |
| Accessible controls | `src/components/ui`, installed ui-sdk, `scripts/primitive-owners.mjs` | Preserve the wrappers, event semantics and single-owner lint. Change sizes and skins at the owner. Keep field styling in input.css. |
| Desktop and phone | `src/features/desktop/{workspace,bars,apps,taskbar}.tsx`, `src/components/ui/window.tsx` | Compose the branded top bar from BrandMark, Clock and existing actions. Shortcuts launch apps while Taskbar shows running windows. A persistent dock needs both behaviors, mobile placement and new artwork. |
| Room gallery | `src/features/rooms/{room-directory,live-rooms}.tsx` | Adapt RoomCard and RoomDirectoryToolbar. The featured layout, room portrait and count exist. Revisit initial window width for three columns. Keep the one-column fallback, search, invites and all empty states. |
| Viewer preview | `src/features/cinema/cinema-room.tsx`, `src/features/rooms/{room-contracts.ts,live-api.server.ts}` | Cinema already renders stacked avatars. Directory data has a viewer count without the viewer identities. Show the count alone until an authorized preview is available. Never substitute arbitrary members or fetch each roster on every poll. |
| Discovery and tests | `src/features/playground/catalog.ts`, `test/component-samples.tsx`, `scripts/{flows,flow-paths,flow-coverage}.mjs` | The playground indexes prototypes, isolated samples exercise controls, and the graph explores transitions. Connect these by owner and scenario. A rendered sample does not prove the scenario passed. |

The launcher needs a mapping for Rooms, Chat, Cinema, Friends and Settings. The reference's telephone and camera do not unambiguously communicate those destinations. Pick metaphors with labels and test recognition. Preserve badges, keyboard names and focus. Resolve the Solar Linear navigation rule explicitly before replacing glyphs. The desktop menu labels and phone status indicators in the art do not establish new product features.

## How to organize decisions

1. **Behavior.** Start each change with a user rule, concrete examples and open questions. [Example Mapping](https://cucumber.io/docs/bdd/example-mapping/) separates those three. Express the settled examples directly in existing browser tests. Avoid maintaining equivalent Gherkin and JavaScript suites.
2. **Ownership.** ui-sdk handles interaction mechanics such as focus trapping. Shared wrappers own accessible defaults, variants, dimensions and states. Features own permissions, wording, network work and composition. Layouts own placement and available space. Extract a shared pattern when callers share behavior and failure paths. Review evidence of reuse, accessibility and versatility as in the [GOV.UK contribution criteria](https://design-system.service.gov.uk/community/contribution-criteria/).
3. **Appearance.** Follow the [Design Tokens format](https://www.designtokens.org/tr/2025.10/format/) for references and the [resolver model](https://www.designtokens.org/tr/2025.10/resolver/) for theme contexts. Use existing CSS variables as the editable source. For example, change the light and dark values of `--workbench` and inspect every dependent surface, including `--chrome`. Introduce a narrower role only when consumers need different outcomes. Keep wallpaper, app surfaces and state colors independently adjustable. A JSON export can wait for another consumer.
4. **Evidence.** Use [Playwright's user-visible assertions](https://playwright.dev/docs/best-practices) for actions, roles and results. Separately measure focus, geometry, colors and hit targets. Use [WCAG 2.2](https://www.w3.org/TR/WCAG22/#target-size-minimum) for target-size criteria and exceptions. Review real screenshots at the intended phone size. The generated artwork guides composition and cannot be a pixel baseline.

## Pilot the New room flow

Start with one real vertical slice. The current path is [RoomDirectoryToolbar](../../frontend/src/features/rooms/room-directory.tsx) → [LiveRooms](../../frontend/src/features/rooms/live-rooms.tsx) → [Dialog](../../frontend/src/components/ui/dialog.tsx) and [RoomEntryForm](../../frontend/src/features/rooms/room-dialogs.tsx) → create mutation → room details. The [flow graph](../../frontend/scripts/flows.mjs) covers opening and cancelling. [Coverage notes](../../frontend/scripts/flow-coverage.mjs) explicitly leave submission open.

The following are proposed browser assertions. Source inspection alone does not verify them.

| Given | When | Observable result |
| --- | --- | --- |
| Rooms is visible | Activate New room by keyboard or touch | Exactly one named Create a room dialog opens. Focus lands inside, preferably on Room name. Tab and Shift+Tab stay inside. |
| Editing | Enter only spaces, then press Enter | Create room stays disabled. No mutation. |
| Editing | Submit “  Film club  ” twice with the first response held | One request with trimmed name. Creating… is visible. No second request. |
| Pending | Press Escape or try Cancel | Current code blocks dismissal. Decide how a stalled request recovers before making this permanent. |
| Request fails | Return a controlled error | Stay in the dialog, preserve text, announce the error, enable retry. Retry makes one further request. |
| Retry succeeds | Return a room and refresh the list | Details open for the returned room, search clears and the list contains that ID once. |
| Editing without a pending request | Cancel or press Escape | No mutation, focus returns to New room. After success, focus should move into the new context. |

The [WAI-ARIA modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) expects Escape to close and normally restores focus to the invoker. The pending exception deserves review. Closing while a mutation is in flight also requires a decision about late success. Do not let a visual migration silently choose.

Use an isolated delayed fixture for failure and retry. Record request count and payload at the fixture boundary. Assert visible results by role and name. In the graph, distinguish editing, pending and failed even when all three share the dialog title. The current path traversal expands each state once. Add a dedicated sequence for failure → retry → success so returning to pending does not lose the history. Recheck Join by invite because it shares the form.

## AI assistance that can be checked

Give the agent a read-only, generated index as its first lookup. Build it on demand outside the app using existing source discovery, TypeScript exports and imports, the prototype catalog and test results. Link to authoritative code instead of copying props or CSS into prose. Handwrite only intent, exceptions and scenario links that cannot be inferred. A missing observation must remain unknown.

Example lookup result, illustrative only

```json
{
  "owner": "src/features/rooms/room-dialogs.tsx#RoomEntryForm",
  "reuseFor": ["create room", "join by invite"],
  "caller": "src/features/rooms/live-rooms.tsx",
  "controls": ["Dialog", "Field", "Input", "Feedback", "Button"],
  "existingFlow": "rooms → create → rooms",
  "unverified": ["pending", "failure", "retry", "focus restoration"]
}
```

- Before editing, return the owner, affected callers, nearest working example and uncovered transitions. Search by purpose as well as symbol. Identify any missing product decision.
- During editing, add the failing behavior example or characterize existing behavior first. Change the narrowest owner. Keep feature-specific compositions in their feature and render the same exports in the playground.
- After editing, run targeted browser tests and repo checks. Record revision, profile, theme, evidence paths and skipped branches. Reject broken references or duplicate ownership in CI. Never allow an agent to approve its own screenshot replacements or weaken an assertion to get green.
- Evaluate usefulness with the same tasks on the same revision, with and without the index. Try a busy room form, a compact toolbar action, a missing viewer preview and keyboard restoration. Compare correct owner choice, duplicate controls, passing behavior, unsupported claims and human review time. Repeat runs. Per [agent evaluation guidance](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents), grade the resulting changes with deterministic checks and reserve visual judgment for reviewers.

## Tooling decision

| Option | Benefit | Cost or adoption trigger |
| --- | --- | --- |
| Existing playground, browser fixtures and generated lookup | Exercises Shiba's actual window, theme, routing and mobile context. Smallest pilot. | We maintain discovery links and scenario reporting. Start here. |
| Storybook | [Interaction stories](https://storybook.js.org/docs/writing-tests/interaction-testing) pair initial state with executable actions. [MCP tools](https://storybook.js.org/docs/ai/reference/mcp-server) expose manifest-backed component docs to agents. | Trial on the same form if finding examples remains slow. Measure provider setup and duplicate fixtures. Replace overlapping samples if adopted. |
| Figma MCP | [Design context](https://www.figma.com/blog/introducing-figma-mcp-server/) can inform generated code when maintained design files exist. | Current references are raster images with no component bindings. Defer until designers maintain reusable source components. |

## Migration order and exit criteria

1. Record current behavior and evidence. Run the New room pilot through both themes, keyboard and touch, including Join regression checks. Validate the lookup against that real task before indexing everything.
2. Port semantic colors, type, focus and the shared controls used by that flow. Compare the same fixtures on desktop, narrow, iPhone and iPad. Check error states independently of success.
3. Port the shell and dock. Exercise closed → open → minimize → restore, app switching, badges, keyboard focus and mobile scrolling. Keep the old paths reachable until replacements work.
4. Port the directory, then Chat, Friends, Cinema, Settings and auth in feature slices. Check dependent screens after each shared change. Keep live media, actual device behavior and persistence separate from fixture claims.

From frontend, use `lint:primitives`, `verify:components`, `verify:borders`, `verify:alignment`, `verify:colors` and `verify:flows` through npm as appropriate. Review the reports and images. Separate measured failures, candidates and coverage gaps. Stop a migration slice when a previously supported action disappears, even if the screenshot improves.
