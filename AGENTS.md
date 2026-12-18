Keep answers short and to the point. Be critical and express a clear opinion.

Before using ui-sdk, follow the ui-sdk skill if installed and read `node_modules/@ui-sdk/react/docs/llms.txt` from the frontend directory. When building a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `node_modules/@ui-sdk/react/docs/rendering.md`.

Use Solar Linear icons for navigation in every selection state. Import icons from the matching style entry in `@solar-icons/react`.

Use `frontend/src/components/ui` for shared controls. Build repeated product-specific compositions beside their feature and reuse them in the playground.

For Shiba alignment work, run `npm run --silent verify:alignment` from frontend. Read the JSON findings and inspect the clean crop and grid before changing CSS. Recheck the same profiles after fixes. Use the alignment workflow in the verify-shiba skill for find-ux-issues sampling and replay. Keep the overlay out of the product.

For app-wide shared-control audits run `npm run --silent verify:components` from frontend. Use the verify-shiba component discovery workflow. Report measured failures separately from review candidates and list coverage gaps. Keep verification in scripts and tests, outside application imports and production build hooks.

Run `npm run --silent verify:borders` from frontend for static field border and focus checks. Compare reported CSS declarations against the focus measurements in verify:components before editing styles.

Run `npm run --silent lint:primitives` from frontend. Each native control and React SDK entry has one owner in `src/components/ui`. Use Input for text, multiline, file, hidden, command and keyboard inputs. Keep field border and focus styling in `input.css`.

For chat and mobile navigation color changes, run `npm run --silent verify:colors` from frontend. Inspect the JSON report and screenshots in the printed directory. Compare both themes and interaction states. Surface coverage and state separation are Shiba design thresholds. Extend the fixtures for uncovered surfaces before claiming coverage.

Shared control sizing belongs in `frontend/src/components/ui`. Use the default or a named size variant defined by the owner. Do not override dimensions, internal padding, typography or size variables in caller CSS, utilities or inline styles. Keep placement and available space in the layout. Add reusable variants at the owner when needed. Run `npm run --silent lint:primitives` and `npm run --silent verify:components` from frontend. Inspect `mobileSizes` in the report for cross-screen measurements, intentional variants, review candidates and missing coverage. Fix same-variant mismatches at the source without baselines or per-caller exceptions.
