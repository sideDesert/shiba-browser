# Shiba interaction benchmarks

Run from frontend with the project's Node version and Playwright browsers installed. Build each revision in its own checkout. Use the same scripts/perf directory and test/browser/social-preview.mjs fixture on both revisions. The main runner uses the local production preview with an in-memory social API. The separate call-memory probe runs a standalone BrowserCall fixture. Neither contacts a live call service or delivers messages externally.

    npm ci
    npm run build
    node scripts/perf/run.mjs --profile=laptop --out=/tmp/shiba-base-laptop-1
    node scripts/perf/run.mjs --profile=phone --out=/tmp/shiba-base-phone-1

Run one browser at a time on an otherwise idle machine. Alternate which revision goes first across pairs. Use fresh output directories. Repeat with candidate paths, then compare.

    node scripts/perf/compare.mjs --paired --json /tmp/shiba-base-laptop-1 /tmp/shiba-next-laptop-1 /tmp/shiba-base-laptop-2 /tmp/shiba-next-laptop-2

The default journeys cover Settings, Lounge, history, SideDesert, mock calls and responsiveness. Pass journey names to restrict a run. Short launch, chat, terminal and idle probes are also available. Use matching profile, engine version, shaping and journey steps. The preview server gets one warm request before each suite. Every journey launches a fresh browser. The desktop sample includes document startup. Server response time is recorded separately.

    node scripts/perf/run.mjs --profile=compact --cpu=3 --latency=100 --bandwidth=750000 launch chat terminal
    node scripts/perf/run.mjs --profile=webkit launch chat terminal
    node scripts/perf/run.mjs --profile=phone --light --shots=settings-open,lounge-open settings lounge
    node scripts/perf/run.mjs --profile=laptop --trace launch
    node scripts/perf/run.mjs --profile=laptop --film --out=/tmp/shiba-film launch chat
    node scripts/perf/film.mjs /tmp/shiba-film/laptop-launch-1.json settings-open

Network latency is in milliseconds and download rate in bytes per second. Upload runs at a quarter of that rate. Chromium supports these controls, CPU slowdown, tracing and film. WebKit uses a separate engine. These profiles cannot predict physical device latency.

## Reading results

Each journey writes a JSON summary with engine, settings, errors, HTTP failures and metrics. JSONL contains the raw measurements for each step. Use the final files for analysis because the live console can miss late events. The comparator rejects diagnostic runs. It checks expected fixture errors and reports failed steps. Use --partial only to compare a successful common prefix after an identified failure. That still exits nonzero.

- **Feedback** uses firstFeedbackEstimate and lastKeyFeedbackEstimate from Event Timing in milliseconds. These are rounded presentation estimates. Fast events below the observation threshold or unsupported entries are missing. firstFrameCallback precedes paint. Use film to inspect actual changed compositor samples. Frames can be skipped and capture adds overhead.
- **Useful result** uses inputToResult from the first recorded input timestamp through the journey assertion, including Playwright observation overhead. lastKeyToResult isolates the final keystroke. For Settings, inputToReady marks the settled state. busy-reopen-and-dial additionally requires a successful immediate tab change. Inspect escape-* signals to see when cancellation arrived.
- **Shutter** separates animation request, ready callback and timeline start. Invalid or reversed clocks suppress slide numbers. Travel callbacks cover scheduled horizontal movement only. A callback count cannot establish smoothness or first displacement.
- **Typing** includes a loaded history burst, edits during a held request, duplicate submission and recovery after failure. inputToLastPresentation includes observed events that finish after the step. It can include a later Enter key. Compare unchanged polling CPU per second of observation and verify a changed poll reaches the UI.
- **Duration** includes locator preparation, two frame callbacks and any collection slack. Explicit idle and animation windows and natural polling intervals are observation periods. Do not report whole-step duration as interaction latency.
- **Paired** medians use candidate minus base per matched trial. Check observation counts, individual actions, failures and the full distribution before interpreting small changes. Keep screenshots, traces and raw fixture payloads outside the production bundle.

Regenerate wallpaper previews with node scripts/wallpaper-thumbnails.mjs after replacing source art.

## Browser memory

Use Node 24 and the same Chromium version on one host. Copy the same benchmark scripts and fixtures into both checkouts, including `test/browser/{social-preview,call-navigation,fixture}.mjs`. Keep the app source and production build specific to each revision. Collect memory separately from timings, films, traces and screenshots.

The examples run both revisions sequentially. Adjust the checkout paths to match your machine. The retention command creates the output directory that the call probe needs. Stop if any command fails. Repeat with fresh directories in reverse order to check variability.

### Linux with Bash

```bash
(
  set -e
  root=$(mktemp -d)
  printf "Output directory %s\n" "$root"
  for revision in base candidate
  do
    cd "/work/shiba-$revision/frontend"
    npm ci
    npx --no-install playwright-core install chromium
    npm run build
    out="$root/$revision"
    node scripts/perf/run.mjs --memory --profile=laptop --cycles=3 --out="$out" retention
    node scripts/perf/run.mjs --memory --profile=phone --cycles=3 --out="$out" retention
    node scripts/perf/call-fixture.mjs "$out/bundle"
    node scripts/perf/call-memory.mjs "$out/call.json" "$out/bundle"
  done
  for file in laptop-retention-1.json phone-retention-1.json call.json
  do
    node scripts/perf/memory-report.mjs "$root/base/$file" "$root/candidate/$file"
  done
)
```

### Native Windows with PowerShell

Use Windows Node and Chromium for Windows memory counters. WSL with Linux Node measures Linux processes. These commands use the npm command shims and quote output paths so spaces in the temporary directory are safe.

```powershell
$root = Join-Path $env:TEMP ("shiba-memory-" + [guid]::NewGuid())
foreach ($revision in 'base', 'candidate') {
    Set-Location -LiteralPath "C:\work\shiba-$revision\frontend" -ErrorAction Stop
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'Dependency install failed' }
    npx.cmd --no-install playwright-core install chromium
    if ($LASTEXITCODE) { throw 'Browser install failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Build failed' }
    $out = Join-Path $root $revision
    foreach ($profileName in 'laptop', 'phone') {
        node scripts/perf/run.mjs --memory "--profile=$profileName" --cycles=3 "--out=$out" retention
        if ($LASTEXITCODE) { throw 'Retention probe failed' }
    }
    node scripts/perf/call-fixture.mjs "$out\bundle"
    if ($LASTEXITCODE) { throw 'Call fixture build failed' }
    node scripts/perf/call-memory.mjs "$out\call.json" "$out\bundle"
    if ($LASTEXITCODE) { throw 'Call probe failed' }
}
foreach ($file in 'laptop-retention-1.json', 'phone-retention-1.json', 'call.json') {
    node scripts/perf/memory-report.mjs "$root\base\$file" "$root\candidate\$file"
    if ($LASTEXITCODE) { throw 'Invalid memory comparison' }
}
```

### Interpreting the pair

- **Retention** cycles through 100 Lounge messages, Settings, a pending guest call and SideDesert. The closed stage leaves the call, closes SideDesert and minimizes Lounge. Idle follows 5.5 seconds later. The phone profile emulates a viewport and touch on the host.
- **Call memory** exercises BrowserCall navigation, chat continuity and teardown with synthetic remote audio and a simulated microphone. The production fixture adds one message each cycle. Omit the bundle path only for a development-server diagnostic. Module transformation can put considerable pressure on memory during that run. The report checks that remote audio detaches, tracks stop and contexts close. Compare each journey with its own baseline.
- **Trends** show cycle zero, the final idle or left checkpoint and the change within each revision. Stage medians exclude cycle zero. The call probe always measures three cycles. No forced garbage collection occurs. Check whether growth repeats across runs before investigating retained references. A single rise can reflect cache warming or collection timing.
- **Units and coverage** are MiB and counts in text, bytes and counts with `--json`. Dashes and JSON nulls mean unavailable. Brackets show partial sample counts. The report checks browser, platform, viewport, cycle count, sampling interval and outcomes. Supply completed JSON files, never JSONL.
- **Linux** reports RSS from `/proc/<pid>/status`. At checkpoints, `smaps_rollup` provides proportional set size (PSS), which apportions shared pages, and private clean plus dirty resident bytes. Where available, `SwapPss` apportions swapped pages. `PSS+swap` sums both proportional counters at each checkpoint before taking medians. Compare this alongside resident PSS when checking for swap pressure. Keep private resident bytes separate. Older captures and kernels without `SwapPss` show missing values. Restricted process access can leave gaps.
- **Windows** reports working set as RSS and private committed bytes. PSS is unavailable. The sampler starts the system Windows PowerShell helper once per browser, even from PowerShell 7. Native Windows collection still needs verification on a Windows host. If the helper is unavailable, blocked or times out, check for missing process values before interpreting results.
- **Peaks** are simultaneous sums across Chromium processes sampled about every 250 ms and at checkpoints. Inspect `memory.peak.total.samples` against `memory.peak.polls` for coverage. Sampling can miss spikes and RSS can count shared pages repeatedly. GPU process memory cannot establish dedicated VRAM usage.
- **Page counters** cover JS heap, DOM nodes and listeners. Raw `rows[].memory.estimates` assumes one RGBA8 surface per DOM canvas, distinct loaded image URL and video frame. CSS backgrounds, offscreen surfaces and extra buffers are outside these estimates. Keep them separate from process totals.

Run the immediate journey to send a trusted ArrowRight directly on dial focus without polling for the control. Run the dial journey for a cold launch, immediate reopen and reopen after 32 seconds on the desktop. Each opening includes a trusted ArrowRight on the enabled dial and a visible Display name field. The full inputToResult includes locator overhead. lastKeyToResult isolates the dial action. The observation window exceeds the 30 second suspended graphics cleanup threshold.

For detached tree diagnosis, repeat both Chromium retention runs separately with --memory --collect --cycles=5. This explicitly collects garbage twice before each idle memory sample. Inspect the idle DOM nodes and event listener counts after warmup. A steady increase warrants checking heap retaining paths. The router previously kept every scrolled chat until navigation, including removed elements. Each chat now handles its own scroll position. Keep these diagnostic runs separate from natural idle and interaction results.

## API traffic

Use the Chromium production preview with the same scripts and fixture on both revisions. Pass `--traffic` with any runner journey. Run these diagnostics separately from timing, film, trace, screenshot and memory measurements. Use a fresh output directory per condition.

    node scripts/perf/run.mjs --traffic --profile=laptop --out=../tmp/traffic-preview api
    node scripts/perf/run.mjs --traffic --gzip --profile=laptop --out=../tmp/traffic-gzip api
    node scripts/perf/run.mjs --traffic --gzip --profile=phone --cpu=3 --latency=100 --bandwidth=750000 --out=../tmp/traffic-phone api
    node scripts/perf/traffic-report.mjs ../tmp/traffic-gzip --steps
    node scripts/perf/traffic-report.mjs ../tmp/traffic-phone --json

The `api` journey exercises desktop, terminal, Settings, group history, a changed poll, direct drafts, switching chats and minimizing Lounge. The report pools requests from completed trials with matching conditions. Compare equal run counts and similar observation windows. Inspect status and outcome counts even when all journey assertions pass.

- `--gzip` routes through a loopback HTTP proxy that streams level 6 gzip for eligible text, HTML, JS, CSS, SVG and JSON. It flushes HTML progressively and bypasses event streams, ranges, encoded bodies and binary files. Small responses can grow. The proxy adds CPU and transport overhead. Use the same mode across paired revisions.
- Journey JSON includes `traffic.summary` for all same-origin HTTP, API and other requests. `traffic.endpoints` groups API methods and operations. `traffic.steps` uses the step active at request start. The waterfall records relative milliseconds from the first request. It saves allowlisted labels and local sequence numbers. Query values, request and response bodies, credentials and raw URLs stay out of the files.
- `decodedBytes` counts delivered response bodies. `encodedBytes` counts encoded network body bytes with zero for local cache hits and revalidation. The collector uses Resource Timing body sizes matched by URL and start, then available HTTP lengths or CDP chunks. `headersBytes` uses observed HTTP/1 response headers. `transferBytes` uses CDP received bytes including protocol overhead, with observed headers for 304s. `uploadBytes` tracks request body lengths when known. Check `observations` for missing values. Text brackets show partial counts. Keep these totals separate from the runner's general Resource Timing fields.
- TTFB and duration percentiles use finished requests. Failed, canceled and pending requests remain in counts. Overlap counts requests starting with another request in flight in the same category (API or other), or any category for the overall total. A repeat matches an earlier GET or HEAD with identical method and URL in that trial. A duplicate overlaps a matching request. Regular polling can repeat even when the response changes.

### Release server comparison

Build both checkouts with `npm run build:civo`. The `--civo` option starts each checkout's Nitro server on loopback with the same synthetic upstream. It measures that revision's static encoding behavior. Run again without `--traffic` in reverse order to measure interactions separately. Use separate output paths for each run.

    node scripts/perf/run.mjs --civo --profile=laptop --traffic --out=../tmp/civo-laptop api
    node scripts/perf/run.mjs --civo --profile=compact --cpu=3 --latency=100 --bandwidth=750000 --traffic --out=../tmp/civo-compact api
    node scripts/perf/traffic-report.mjs ../tmp/civo-laptop --steps

The desktop, group and minimized idle observations each span 12.5 seconds. Direct idle lasts 11 seconds. The fixture exercises fallback polling because it has no live socket service. A changed message can arrive at any point in the poll cycle. Compare the interval and delivery correctness alongside the observed wait. Poll counts can vary with the length of other actions. Chromium can report a canceled network load after providing a bodyless 304 to fetch. Check the status and headers alongside the outcome. The browser data-refresh tests cover successful reuse and later changed content. Totals describe the browser boundary. The upstream still serves a freshly authorized message page.

### Resize and touch regressions

    node scripts/perf/run.mjs --profile=laptop --out=/tmp/shiba-drag resize
    node scripts/perf/run.mjs --profile=phone --out=/tmp/shiba-rotate resize
    node scripts/perf/run.mjs --profile=webkit --out=/tmp/shiba-rotate-webkit resize
    node --test --test-concurrency=1 test/browser/mobile-send.test.mjs

The resize journey loads 100 messages, types through repeated size changes and logs the first visible row and bottom distance. Desktop includes zoom and two ten-step handle drags. Touch includes rotation and synthetic keyboard geometry. Repeat separately with --light and --shots=resize-reading,resize-repeated-input for visual checks. Step totals include driver round trips for every mouse move, resize and key. Inspect worst frame gaps and browser event durations separately.

The mobile tests use trusted browser taps and simulate the visual viewport shrinking while the field is focused and expanding on blur. Confirm the physical keyboard and IME separately on Android and iOS. In a test group and direct chat, send once with a reply while typing the next draft over a delayed connection. Check keyboard stability, one delivery, correct quoted text, preserved next draft and explicit retry on failure.
