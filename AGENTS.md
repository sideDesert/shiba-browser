Keep answers short and to the point. Be critical and express a clear opinion.

For completed Shiba application changes, test the isolated patch, commit only this task's changes, push to `main`, and monitor the GitHub Actions release through production verification before finishing. Report the commit and release result or the specific blocker. Respect explicit requests to keep work local, use a PR, or defer deployment. Never publish unrelated edits or deploy for read-only tasks.

Deploy Shiba application code to production only through the GitHub Actions release workflows for commits pushed to `main` that pass CI. Never publish a locally built production image or set a production application image with `kubectl`. Roll back through a revert on `main` and the same CI path.

Before using ui-sdk, follow the ui-sdk skill if installed and read `node_modules/@ui-sdk/react/docs/llms.txt` from the frontend directory. When building a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `node_modules/@ui-sdk/react/docs/rendering.md`.

Use Solar Linear icons for navigation in every selection state. Import icons from the matching style entry in `@solar-icons/react`.

Use `frontend/src/components/ui` for shared controls. Build repeated product-specific compositions beside their feature and reuse them in the playground.

For Shiba alignment work, run `npm run --silent verify:alignment` from frontend. Read the JSON findings and inspect the clean crop and grid before changing CSS. Recheck the same profiles after fixes. Use the alignment workflow in the verify-shiba skill for find-ux-issues sampling and replay. Keep the overlay out of the product.

For app-wide shared-control audits run `npm run --silent verify:components` from frontend. Use the verify-shiba component discovery workflow. Report measured failures separately from review candidates and list coverage gaps. Keep verification in scripts and tests, outside application imports and production build hooks.

Run `npm run --silent verify:borders` from frontend for static field border and focus checks. Compare reported CSS declarations against the focus measurements in verify:components before editing styles.

Run `npm run --silent lint:primitives` from frontend. Each native control and React SDK entry has one owner in `src/components/ui`. Use Input for text, multiline, file, hidden, command and keyboard inputs. Keep field border and focus utilities in `input.tsx`.

For chat and mobile navigation color changes, run `npm run --silent verify:colors` from frontend. Inspect the JSON report and screenshots in the printed directory. Compare both themes and interaction states. Surface coverage and state separation are Shiba design thresholds. Extend the fixtures for uncovered surfaces before claiming coverage.

Shared control sizing belongs in `frontend/src/components/ui`. Use the default or a named size variant defined by the owner. Do not override dimensions, internal padding, typography or size variables in caller CSS, utilities or inline styles. Keep placement and available space in the layout. Add reusable variants at the owner when needed. Run `npm run --silent lint:primitives` and `npm run --silent verify:components` from frontend. Inspect `mobileSizes` in the report for cross-screen measurements, intentional variants, review candidates and missing coverage. Fix same-variant mismatches at the source without baselines or per-caller exceptions.

For changes to Shiba's visual values, read the shiba-tokens skill at `.agents/skills/shiba-tokens/SKILL.md`. From frontend, search `npm run --silent tokens -- --static <purpose>` before introducing a token. Reuse existing roles. Add a new one only when the closest role must change independently, and record why in `src/shared/theme/tokens/guidance.json`. Use Tailwind utilities in components and stories. Only `frontend/src/styles.css` may contain global CSS. Keep token values in its named `tokens.*` layers. Review all affected consumers and both themes with `npm run --silent tokens -- <role>`. Run `npm run lint:tokens` and `npm run test:tokens`. See `docs/design/tokens.md` for scope and verification.
