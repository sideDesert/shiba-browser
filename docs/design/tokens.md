# Shiba design tokens

[Visual target](README.md) · [Token sources](../../frontend/src/styles.css) · [Agent skill](../../.agents/skills/shiba-tokens/SKILL.md)

The migration preserves the current appearance. The approved mockups describe a future palette. CSS owns values. The registry reads CSS and usage guidance on demand, so there is no generated catalog to edit or commit.

## Find an existing decision

Run these commands from `frontend`.

```sh
npm run --silent tokens -- --static "primary"
npm run --silent tokens -- action-primary-fill
npm run --silent tokens -- button.tsx
npm run --silent tokens -- '#e76a3c'
npm run --silent tokens > ../tmp/shiba-tokens.json
```

The first command only reads source. The rest use Playwright Chromium to compute both themes, without running Shiba or signing in. On a fresh installation run `npm ci` and `npx playwright-core install chromium` first. Omit the search term for the full JSON array. Search checks names, purpose, source values, computed values and affected files.

Each record includes the declaration location, purpose, CSS value, dependencies, reverse dependencies, direct consumers, scoped overrides and files reached through aliases. Computed values describe the default root with a 16px base font. Component and media-query overrides require checking the corresponding UI. Files are static references, not a runtime list of every screen importing a component.

## Decide whether to add a token

1. Find the existing component variant and nearest role. A new button in Rooms normally uses the shared primary variant. It needs no new color.
2. Describe a change that should affect the proposed role while leaving its nearest neighbor alone. If that is hard to explain, reuse the neighbor.
3. Prefer an existing palette input. An interaction role can start with the same value as another role. For example, shifting an action fill must leave keyboard focus under independent control.
4. Put the declaration in the corresponding layer of `src/styles.css`. Add a matching entry without the leading `--` to [guidance.json](../../frontend/src/shared/theme/tokens/guidance.json). Explain who uses it and why it may vary. Avoid repeating a hex value or simply restating the name.
5. Check the dependent roles, overrides and consumers. A change to a custom property at a descendant does not automatically recalculate an inherited alias declared on the root. Check the scope where the alias is computed.

| Owner | Belongs here |
| --- | --- |
| `tokens.primitives` | Private palette inputs and the radius scale exposed to Tailwind |
| `tokens.semantic` | Shared roles for surfaces, text, actions, feedback, selection and focus |
| `tokens.components` | Independent component decisions, including legacy artwork colors |
| `tokens.materials` | Shadows, scrims, highlights and backdrops |
| `tokens.typography` | Font family and type metrics beyond the existing Tailwind scale |
| `tokens.spacing` | Fixed spacing steps, control heights and common insets |
| `tokens.motion` | Reusable transition durations and easing |

Use the existing Tailwind scale for relative spacing. Fixed pixel steps retain existing geometry as the root font changes. Do not round a value to a nearby step during an appearance-preserving migration. Keep component-specific positioning, runtime viewport measurements, image URLs, icon clearance, animation sequencing and nested radius calculations local. Shared controls own their sizes and focus treatments. Use the installed ui-sdk defaults through Shiba wrappers.

## Trace an action

`RoomDirectoryToolbar` requests the toolbar size and primary variant of Button. The [owner](../../frontend/src/components/ui/button.tsx) consumes `--action-primary-fill`, `--action-primary-text` and `--action-primary-fill-hover`. The outline uses `--focus-ring`. The composer overrides these roles locally. Verify it alongside Rooms. The primary fill and inset focus ring still match in the current palette. That known focus visibility issue needs a separate visual decision.

## Enforcement

Run `npm run lint:tokens` and `npm run test:tokens` on every token change. The regular `npm run lint` includes the static checks. The [CI workflow](../../.github/workflows/design-tokens.yml) also runs `node --test test/browser/tokens.test.mjs` and resolves the full registry. No browser or audit dependency runs in the production build.

| Result | Meaning |
| --- | --- |
| Error | Misplaced global token, duplicate definition or primitive value, undefined reference, cycle, unreachable token, missing or orphaned guidance, private palette access or a detected literal design value |
| Browser error | A value fails to resolve for its CSS property in a theme |
| Review | Roles in the same category share a normalized expression. Compare intent and states before merging. |
| Manual review | Whether a reason is credible, dynamically assembled styles, local cascade, contrast over images and behavior in the rendered product |

[Reviewed distinctions](../../frontend/src/shared/theme/tokens/distinctions.json) record the exact names, shared expression and reason for keeping roles independent. A new name matching that expression still appears in review. Trace its consumers before extending a group. If a role changes expression, category or name, update its group and remove groups with fewer than two members. Stale entries fail lint. Primitive duplication always fails.

The static scan uses PostCSS and Babel. Storybook files contribute token references for discovery. Literal value checks cover application source. It checks literal color syntax, Tailwind palette utilities, common direct font sizes and weights, radii, padding, gaps and transitions. It does not evaluate arbitrary JavaScript, infer every CSS expression, or prove that a local variable is in scope on a particular element. Equivalent expressions in different color spaces can require human review. Inline browser theme metadata mirrors the palette in theme.tsx. The audit checks the mirrored values. Keep published names static.

For visual verification follow [AGENTS.md](../../AGENTS.md). Compare both themes using the same profiles and stable fixtures. Include default, hover, selected, keyboard focus, disabled, and coarse pointer states where applicable. Review candidates separately from measured failures. A passing registry is no proof of focus visibility or contrast.

## Migration record

The old 151 component color declarations map to 150 retained decisions before consolidation. The only unused entry removed was `--selection-ink`. The three shared featured-card roles replace duplicate Cinema and Rooms foreground and background declarations. Their scrims remain independent. Settings and window movement share the chrome focus role. Selection moved out of conversation rows, and skeletons no longer depend on those rows. Primary action colors and focus can now evolve independently of decorative accent. The migration did not apply the new visual designs.

The first duplicate review merged the screening and playground video canvas into `--media-background` and their destructive controls into `--media-danger-text`. Room banners and featured cards share `--text-on-artwork`. Keep the artwork scrims and secondary text independent.
