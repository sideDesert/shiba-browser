# Shared component inventory

Current working tree, 19 December 2026. This is a discovery snapshot for [the migration proposal](research.md). Each cell shows one observed state per shared TSX owner, preferring a screen over a standalone sample. Screen checks use local fixture data. A sample-only result says nothing about whether production uses the module. Feature compositions and user journeys need separate coverage.

| Shared owner | Light | Dark |
| --- | --- | --- |
| [avatar.tsx](../../frontend/src/components/ui/avatar.tsx) | chat | chat |
| [brand-mark.tsx](../../frontend/src/components/ui/brand-mark.tsx) | sample-account | sample-account |
| [button.tsx](../../frontend/src/components/ui/button.tsx) | rooms | rooms |
| [chat-message.tsx](../../frontend/src/components/ui/chat-message.tsx) | chat-conversation | chat-conversation |
| [checkbox.tsx](../../frontend/src/components/ui/checkbox.tsx) | settings-sounds | settings-sounds |
| [clock.tsx](../../frontend/src/components/ui/clock.tsx) | sample-account | sample-account |
| [command-palette.tsx](../../frontend/src/components/ui/command-palette.tsx) | sample-command | sample-command |
| [copy-code-button.tsx](../../frontend/src/components/ui/copy-code-button.tsx) | friends | friends |
| [count-badge.tsx](../../frontend/src/components/ui/count-badge.tsx) | sample-account | sample-account |
| [dialog.tsx](../../frontend/src/components/ui/dialog.tsx) | rooms-join | rooms-join |
| [feedback.tsx](../../frontend/src/components/ui/feedback.tsx) | sample-account | sample-account |
| [field.tsx](../../frontend/src/components/ui/field.tsx) | rooms-join | rooms-join |
| [icon-tooltip-button.tsx](../../frontend/src/components/ui/icon-tooltip-button.tsx) | sample-tooltip | sample-tooltip |
| [image-choice.tsx](../../frontend/src/components/ui/image-choice.tsx) | settings-wallpaper | settings-wallpaper |
| [input.tsx](../../frontend/src/components/ui/input.tsx) | rooms | rooms |
| [invite-code-field.tsx](../../frontend/src/components/ui/invite-code-field.tsx) | sample-directory | sample-directory |
| [invite-qr.tsx](../../frontend/src/components/ui/invite-qr.tsx) | sample-directory | sample-directory |
| [menu.tsx](../../frontend/src/components/ui/menu.tsx) | sample-menu | sample-menu |
| [message-composer.tsx](../../frontend/src/components/ui/message-composer.tsx) | chat-conversation | chat-conversation |
| [pagination.tsx](../../frontend/src/components/ui/pagination.tsx) | sample-directory | sample-directory |
| [person-row.tsx](../../frontend/src/components/ui/person-row.tsx) | friends | friends |
| [person-rows-skeleton.tsx](../../frontend/src/components/ui/person-rows-skeleton.tsx) | sample-directory | sample-directory |
| [photo-input.tsx](../../frontend/src/components/ui/photo-input.tsx) | sample-account | sample-account |
| [popover.tsx](../../frontend/src/components/ui/popover.tsx) | sample-popover | sample-popover |
| [reference-id.tsx](../../frontend/src/components/ui/reference-id.tsx) | sample-account | sample-account |
| [search-field.tsx](../../frontend/src/components/ui/search-field.tsx) | rooms | rooms |
| [section-layout.tsx](../../frontend/src/components/ui/section-layout.tsx) | friends | friends |
| [segmented-control.tsx](../../frontend/src/components/ui/segmented-control.tsx) | chat | chat |
| [select.tsx](../../frontend/src/components/ui/select.tsx) | sample-choices | sample-choices |
| [skeleton.tsx](../../frontend/src/components/ui/skeleton.tsx) | sample-directory | sample-directory |
| [split-pane.tsx](../../frontend/src/components/ui/split-pane.tsx) | sample-directory | sample-directory |
| [tabs.tsx](../../frontend/src/components/ui/tabs.tsx) | friends (iphone) | friends (iphone) |
| [ticket-button.tsx](../../frontend/src/components/ui/ticket-button.tsx) | sample-account | sample-account |
| [toast.tsx](../../frontend/src/components/ui/toast.tsx) | sample-toast | sample-toast |
| [toolbar.tsx](../../frontend/src/components/ui/toolbar.tsx) | rooms | rooms |
| [tooltip.tsx](../../frontend/src/components/ui/tooltip.tsx) | sample-tooltip | sample-tooltip |
| [window.tsx](../../frontend/src/components/ui/window.tsx) | rooms | rooms |

**light** — 17 screen owners, 20 sample only, 0 measured failures, 0 mobile size mismatches. 4602 checks across 116 captures.

**dark** — 17 screen owners, 20 sample only, 0 measured failures, 0 mobile size mismatches. 4602 checks across 116 captures.

## Review candidates in both themes

- Desktop Friends, Unfriend button. The glyph center differs by about 1.16 CSS pixels. Optical alignment needs judgment.
- Static CSS review flags the filter icon's 1px upward translation in segmented-control.css.
- iPhone list row font weights differ between Chat (500) and Friends (400). Check the intended hierarchy before changing either.

## Limits

Each theme recorded 104 mobile comparisons, six variant groups and 25 coverage gaps. Gaps include non-mobile profiles, controls seen on only one screen and embedded or unclassified controls. These are measurement limits. The audit does not establish keyboard recovery, network outcomes, persistence, live media or real device behavior.

Reproduce from frontend with `npm run --silent verify:components` followed by `node scripts/verify-alignment.mjs --components --light`. Inspect report.json in each printed directory.
