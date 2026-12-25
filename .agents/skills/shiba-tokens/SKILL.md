---
name: shiba-tokens
description: Reuse, change and audit Shiba design tokens when editing frontend styles, theme values, Tailwind utilities or visual states. Use for token discovery, duplicate prevention and impact analysis.
---

Work from frontend. Read ../docs/design/tokens.md for scope and examples.

1. Run `npm run --silent tokens -- <purpose>` before adding a value. Search related words and inspect the owner, usage notes, dependencies and consumers. Prefer existing semantic roles. Use the named size or variant at the control owner.
2. If a role appears missing, identify the nearest alternative. State a concrete future change that should affect one but spare the other. If there is none, reuse the role. Equal current colors alone do not justify coupling two roles.
3. Edit the CSS owner and the reason in src/shared/theme/tokens/guidance.json together. Reuse a primitive for identical inputs. Keep layout coordinates, runtime dimensions and measurements local. Avoid overrides at callers.
4. Run `npm run lint:tokens`, `npm run test:tokens` and `npm run --silent tokens -- <role>`. Inspect both resolved themes, review candidates and transitive consumers. Never suppress an error by adding a dummy use, duplicating an alias or changing the checker.
5. Follow AGENTS.md for affected surfaces. Compare before and after in both themes. Check focus combined with hover or selection, disabled controls and overlays. Report changed visuals, unobserved states and deliberate independent roles.
