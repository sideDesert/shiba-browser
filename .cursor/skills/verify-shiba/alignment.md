# Alignment workflow for agents

From frontend run `npm run --silent verify:alignment`. It builds once, then checks
Rooms, Friends, Chat filters, the idle composer, a reply and a multiline draft
using the isolated social fixture. Chromium runs desktop and narrow. WebKit
emulates iPhone and iPad portrait. No messages are sent.

Use `node scripts/verify-alignment.mjs desktop ipad --light` on an existing
build for a subset. Profiles are desktop, narrow, iphone and ipad. Omit --light
for dark. Parse stdout as JSON. Exit 0 means measured checks passed, 1 means a
rule failed or a baseline crop changed, 2 means incomplete browser evidence.
Build or startup errors may exit before a report is available. Inspect stderr.

1. Save the printed dir. Read report.json and inspect the relevant full PNG,
   .crop.png and .grid.png. Cyan shows element bounds and centers, yellow shows
   rendered SVG ink bounds, red marks failed comparisons. Grid spacing is 4 CSS
   pixels relative to the measured region. It is a guide, not a rounding rule.
2. Check signed actual minus expected deltas in CSS pixels. DOM tolerance defaults
   to 0.25px and icon comparisons use 0.5px for rasterization. Ink bounds are
   measured by hiding SVGs for a second capture. They cannot judge visual weight.
   Confirm the issue in the clean image and trace the owning CSS. Preserve hit areas.
3. With find-ux-issues installed, run `sh scripts/alignment-patches.sh "$before"`
   using the first report directory. Inspect all sheets. Use the printed patch
   directory for replay. Requires Python with Pillow or uv.
4. After editing, rebuild and repeat with the same theme and profiles using
   `npm run --silent verify:alignment -- --baseline "$before"`. Compare only
   corresponding crops. Changed pixels above 12 RGB levels appear red in diff
   PNGs. Inspect size changes separately. Intentional changes also exit 1.
   Never replace a baseline automatically. Rerun without baseline for the rule verdict.
5. Run `sh scripts/alignment-patches.sh "$after" "$patches/manifest.json"`
   then sample afresh without the manifest. When crops resize, repeat both
   sampling and replay with `--full` before the directory argument to anchor
   patches to the viewport. Report visual findings and untested
   states. Review other interactions with the mobile driver.

Extend scripts/alignment.mjs with scoped selectors and explicit relationships
for new surfaces. Register a state in scripts/verify-alignment.mjs and expose it
in verify-mobile.mjs if useful. For a new rule reproduce its failure first.
Never silence a real discrepancy by increasing tolerances.

## Automatic shared component discovery

Run `npm run --silent verify:components` from frontend for a fresh build. Use
`node scripts/verify-alignment.mjs --components --light` on the same build for
light mode. Append desktop, narrow, iphone or ipad to select profiles. This is
an opt-in audit against a local fixture. Keep it out of runtime and deployment.

Parse the single JSON summary on stdout. Use dir/report.json for findings, source
candidates, staticReview, unobserved files and per-state measurements. Exit 1
indicates measured failures and 2 indicates incomplete browser coverage. A failed
build, marker check or startup can stop before JSON output. Inspect stderr first.

The runner enumerates desktop shortcuts, section navigation and search controls.
It opens known safe dialogs and a reply without submitting anything. Shared TSX
class names and SDK slots identify rendered instances. Counts include repeated
observations across states. The runner also bundles test/component-samples.tsx in memory
and renders isolated examples through a Playwright-only route. Check inApp,
fixtureOnly and evidence by file and profile. A hidden target, a missing sample
or a shared module with no measurements on any requested profile fails coverage.
Add a safe interaction or a real example with a visible target for new modules.
Never click arbitrary actions to raise coverage.

Run `npm run --silent verify:borders` for a browser-free CSS check. Exit 1 means
review findings. The field reference is a single 1px solid border using --rim
at rest and --field-focus on focus. Inspect staticReview and the focus objects
in sample-search, sample-standalone and sample-composer before changing styles.
The CSS check compares declarations on recognized selectors outside playground.
It cannot resolve the cascade, dynamic classes or inline styles. Preserve visible
keyboard focus when addressing a finding.

Group by component, rule and source before reporting. Check the issue crop, the
corresponding full PNG and the marked frame. Sources are matching selectors and
may include inactive media rules. Verify the cascade before editing. Nested
radii compare visible corner radii with the parent radius minus the measured
edge inset when the two insets agree within 0.5 CSS pixels. The scanner skips
non-painted fills and corners beyond the outer arc. Ink offsets, asymmetric
padding, hover movement and literal CSS values need visual review. The hover
probe samples one enabled representative per control style per pointer frame.

For find-ux-issues, use `sh scripts/alignment-patches.sh --full "$dir"`. Replay
against the same profiles, theme and viewport with the earlier manifest as the
last argument. Use verify:alignment for strict comparisons to saved crop baselines.
