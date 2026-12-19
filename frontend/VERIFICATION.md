# Reviewing Shiba flows

Run `npm run --silent verify:flows` in frontend. To limit the run, append
`-- desktop narrow` or `-- iphone ipad`. Add `--light` for a light OS preference.
Use the printed directory's index.html to inspect the screenshots, report.json
to trace failures and coverage.json to see the graph and known gaps. The
frontend job publishes these with the alignment crops in shiba-ui-review.

Each named state in scripts/flows.mjs has a visible postcondition and named
outgoing actions. DFS executes every declared edge including cycles and
alternative entries. It expands each state's outgoing actions once. If two
paths leave different permissions, data or UI, give those destinations separate
names. Replaying a branch starts with a fresh context and a reset fixture.
This is a local preview. Never enter credentials or point it at production.

For a feature change, add the new paths, including cancellation, empty, failure
and retry states where applicable. Include the defect as a failing assertion on
the old build. Run again after the fix. Inspect every affected screen at full
size, including its neighbors and return path. Check controlsForReview against
the feature changes. It compares visible labels to input and click labels,
so duplicates, hidden windows and unlabeled controls need manual review.
Record missing scenarios in scripts/flow-coverage.mjs.

For visual comparisons run `npm run --silent verify:flows -- desktop --baseline /path/to/reviewed-run`.
Use the same environment, theme and profiles. Missing images, dimension changes
and pixel changes above the alignment tolerance fail the comparison. Inspect
diff images and never auto-approve a baseline. CI gates transitions and measured
layout. Screenshots still require visual review. Use separate integration and
physical device tests for the live features listed in coverage.json.
