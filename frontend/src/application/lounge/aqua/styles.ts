export const aqua = {
  unit: `aq-unit select-none [container:aqua_/_size] h-full min-h-0
    [color-scheme:var(--lounge-scheme,light)] text-(--text) [font-family:var(--lounge-font)]
    tracking-tight`,
  display: `aq-display min-w-0 min-h-0 [&_.screen-glyphs]:min-w-full
    motion-safe:[&_.glyph-text]:animate-[aq-ignite_250ms_4.85s_ease-out_backwards]`,
  bubble: `aq-bubble relative isolate min-w-0 wrap-anywhere leading-[1.18]
    p-[calc(var(--space-em-15)_+_var(--space-1))_var(--space-em-80)] font-medium
    @max-[840px]/aqua:px-(--space-em-56)`,
  aquaWindow: "aqua-window",
  case: `aq-case [--lounge-control-font-size:var(--aq-control-size)] [--aq-control-size:clamp(var(--type-body),min(1.7cqw,2.5cqh),var(--type-callout))]
    text-[length:var(--lounge-control-font-size)] leading-[1.2]
    relative h-full rounded-[inherit] isolate`,
  panel: "aq-panel flex flex-col min-w-0 min-h-0 rounded-(--radius-relative-65) overflow-hidden",
  lobby: `aq-lobby absolute inset-0 grid grid-cols-1
    grid-rows-[var(--aq-toolbar)_var(--aq-seam)_minmax(0,1fr)_var(--aq-footer)]
    p-[var(--aq-bezel)_var(--aq-bezel)_0] z-1`,
  theatre: `aq-theatre absolute inset-0 grid grid-cols-1 p-[var(--aq-bezel)_var(--aq-bezel)_var(--space-4)]
    grid-rows-[0px_0px_minmax(0,1fr)_auto]`,
  bar: `aq-bar aqua-brushed grid grid-cols-[16%_repeat(4,1fr)_32%] items-stretch min-h-0
    @max-[535px]/aqua:grid-cols-[17%_repeat(4,minmax(0,1fr))_23%]
    pointer-coarse:@max-[310px]/aqua:[&&]:grid-cols-[16%_repeat(4,45px)_minmax(0,1fr)]`,
  body: `aq-body aqua-brushed grid grid-cols-[23.5%_minmax(0,1fr)_26.5%] [--aq-gap:clamp(4px,0.5cqw,9px)]
    gap-(--aq-gap) min-h-0 p-(--aq-gap) [--panel-cap:calc(clamp(22px,4.1cqh,38px)_+_2px)] pointer-coarse:[&&]:[--panel-cap:var(--toolbar-touch-height)]
    aqua-narrow:data-[watch=false]:grid-cols-[31%_minmax(0,1fr)] aqua-narrow:[&_aside:last-child]:hidden
    @max-[535px]/aqua:[&&[data-watch=false]]:grid-cols-1 @max-[535px]/aqua:[&_aside]:hidden
    [@container_aqua_(height_<_340px)]:[&&[data-watch=false]]:grid-cols-1
    [@container_aqua_(height_<_340px)]:[&_aside]:hidden`,
  caption: "text-[length:var(--type-scale-90)] text-(--lounge-muted)",
  sheet: `aq-sheet aqua-brushed relative inset-auto m-0 flex flex-col items-center gap-0
    overflow-hidden text-(--lounge-text) [font-size:inherit] w-[min(90%,340px)] max-h-[90%]
    p-[0_var(--space-em-60)_var(--space-em-65)] rounded-(--radius-relative-60)`,
  phosphor: `aq-phosphor absolute inset-0 size-full pointer-events-none grid place-items-center [scale:1.075]`,
  glass: "aq-glass absolute inset-0 size-full pointer-events-none",
  seed: "aq-seed opacity-0 motion-safe:animate-[aq-expand_150ms_linear_forwards]",
  orbit: "aq-orbit origin-center [transform-box:fill-box] opacity-72 pointer-fine:motion-safe:animate-[aq-travel_4s_linear_infinite] pointer-fine:motion-safe:opacity-0",
  planet: "aq-planet motion-safe:animate-[aq-ignite_150ms_ease-out_backwards]",
  star: "aq-star motion-safe:animate-[aq-ignite_250ms_2s_ease-out_backwards]",
  icon: "aq-icon inline-block align-middle flex-none w-[1.5em] h-auto aspect-square",
  tool: `aq-tool relative inline-flex items-center flex-col justify-center h-[calc(100%_-_2_*_var(--tool-gap))]
    w-[min(8em,calc(100%_-_8px))] py-(--space-2) [--tool-gap:clamp(4px,0.85cqh,9px)]
    text-[length:var(--type-scale-94)] font-semibold
    [&_.aq-icon]:w-[min(7cqw,calc(var(--aq-toolbar,14cqh)_-_2_*_var(--tool-gap)_-_1.35em_-_4px))]
    @max-[535px]/aqua:text-[length:var(--type-micro)] @max-[535px]/aqua:w-full
    @max-[350px]/aqua:[&_.aq-long]:hidden [@container_aqua_(height_<_340px)]:[&_.aq-icon]:w-(--space-24)`,
  badge: `aq-badge absolute top-[5%] right-[max(0px,calc(50%_-_min(3.5cqw,4cqh)_-_0.4em))]
    rounded-(--radius-circle) min-w-[1.65em] px-(--space-em-20) leading-[1.6] text-(--lounge-badge-ink)
    @max-[535px]/aqua:text-[length:var(--type-dial-micro)]`,
  start: `aq-start flex items-center justify-evenly gap-(--space-em-45) relative p-[0_5%]
    [&_.aq-icon]:w-[min(7cqw,calc(var(--aq-toolbar,14cqh)_-_1em))]
    @max-[840px]/aqua:p-[0_2%] aqua-narrow:[&_.aq-icon]:hidden`,
  actions: `aq-actions flex flex-wrap items-center justify-evenly gap-(--space-em-45) p-(--space-em-55) [&>button]:flex-1
    @max-[840px]/aqua:gap-(--space-em-20)
    @max-[840px]/aqua:text-[length:var(--type-scale-92)] aqua-narrow:text-[length:var(--type-scale-100)]
    [@container_aqua_(height_<_525px)]:p-(--space-em-40)`,
  stack: `aq-stack [--upper:1fr] [--lower:1fr] grid
    grid-rows-[minmax(var(--panel-cap),var(--upper))_minmax(var(--panel-cap),var(--lower))] grid-cols-1
    min-h-0 gap-(--aq-gap) [&:has(>.aq-panel:first-child[data-folded=true])]:[--upper:0fr]
    [&:has(>.aq-panel:last-child[data-folded=true])]:[--lower:0fr]
    motion-safe:[transition:grid-template-rows_var(--duration-picker)_var(--ease-control)]`,
  nav: "aq-nav [&&]:[--upper:2.1fr]",
  chevron: `aq-chevron origin-center [[aria-expanded=false]_&]:[transform:rotate(-90deg)]
    motion-safe:[transition:transform_var(--duration-notice)_var(--ease-control)]`,
  fold: `aq-fold grid grid-cols-1 grid-rows-[1fr] [&[inert]]:grid-rows-[0fr] [&>div]:flex [&>div]:flex-col [&>div]:min-h-0
    [&>div]:overflow-clip [&_.aq-row]:ml-[1.8em] @max-[840px]/aqua:[&_.aq-row]:ml-[1em]
    motion-safe:[transition:grid-template-rows_var(--duration-picker)_var(--ease-control)]`,
  heading: `aq-heading relative flex min-w-0 [&_svg]:shrink-0 items-center gap-(--space-em-42) min-h-[clamp(22px,4.1cqh,38px)]
    p-[0_var(--space-em-55)] font-bold text-[length:calc(1em_+_var(--space-1))]
    [text-shadow:0_1px_1px_var(--lounge-engraving,var(--lounge-highlight))] [&_svg]:w-[0.85em]
    [&_svg]:h-[0.85em] [&_svg]:[stroke-width:2.5]`,
  row: `aq-row min-w-0 leading-[1.2] [&_svg:not(.aq-icon,.aq-conversation)]:w-[0.85em] [&_svg:not(.aq-icon,.aq-conversation)]:h-[0.85em]
    [&_svg:not(.aq-icon,.aq-conversation)]:[stroke-width:2.5] flex items-center gap-(--space-em-35) text-left
    whitespace-nowrap min-h-[clamp(1.5em,3.25cqh,2em)] [&:has(.aq-label)]:gap-0`,
  empty: "grid min-h-full place-items-center p-(--space-em-75) text-center",
  content: `aq-content flex-1 min-h-0 overflow-auto rounded-(--radius-relative-60) aqua-scroll
    [&:has(>.aq-chat)]:overflow-clip`,
  log: `aq-log aqua-scroll p-(--space-em-85) overflow-auto overscroll-contain will-change-transform pointer-fine:[contain:strict]
    text-[length:max(var(--type-control),1em)] [&_em]:text-[length:var(--type-label)] [&_em]:ml-[2.2em]
    [&_em]:text-(--lounge-muted) @max-[840px]/aqua:px-(--space-em-48)`,
  list: `aq-list aqua-scroll flex flex-col items-stretch p-[var(--space-em-45)_var(--space-em-75)] font-medium
    overflow-auto gap-(--space-em-22) [&_.aq-row]:min-h-[clamp(var(--space-22),4.3cqh,var(--space-32))]
    [&_.aq-icon]:w-[1.8em] @max-[840px]/aqua:p-[var(--space-em-40)_var(--space-em-70)]
    [@container_aqua_(height_<_525px)]:gap-0 [@container_aqua_(height_<_525px)]:[&_.aq-icon]:w-[1.55em]`,
  folder: `aq-folder flex flex-col items-stretch p-[var(--space-em-15)_var(--space-em-42)] font-medium
    overflow-visible [&>button:first-child]:font-bold [&>button:first-child_.aq-row]:font-bold
    [@container_aqua_(height_<_525px)]:[&_.aq-row]:min-h-[1.25em]
    [@container_aqua_(height_<_525px)]:[&_.aq-icon]:w-[1.25em]
    [@container_aqua_(height_<_525px)]:[&_.aq-label]:py-0`,
  presence: `mx-(--space-4) size-(--space-8) shrink-0 rounded-full bg-current
    text-(--lounge-focus) data-[state=screening]:text-(--lounge-gold)
    [box-shadow:0_0_var(--space-4)_currentColor,inset_0_var(--space-1)_var(--lounge-highlight)]`,
  label: "aq-label min-w-0 truncate flex-1 p-[var(--space-em-10)_var(--space-em-45)] rounded-(--radius-relative-100)",
  members: "aq-members h-full flex flex-col justify-between",
  idle: `aq-idle text-center h-full flex flex-col justify-center items-center gap-[1.5cqh] p-(--space-em-60) font-medium
    text-[length:var(--type-label)]`,
  computer: "aq-computer w-[90%] min-h-0 max-h-[82%] [filter:drop-shadow(0_4px_3px_var(--lounge-art-shadow))]",
  mark: `aq-mark flex items-center font-extrabold text-[length:clamp(8px,min(1cqw,1.65cqh),13px)]
    text-(--lounge-brand) gap-(--space-em-40) pl-(--space-em-40)`,
  chat: "aq-chat h-full grid grid-rows-[minmax(0,1fr)_auto]",
  date: `aq-date text-[length:var(--type-label)] flex items-center gap-(--space-em-60) text-(--lounge-muted)
    justify-center min-h-[3.4cqh]`,
  line: `aq-line pointer-fine:[contain:layout_style] [&_time]:text-[length:var(--type-label)] [&_time]:text-(--lounge-muted) [&_time]:ml-auto
    [.aqua-window:has(>.window-grip:active)_&]:[content-visibility:auto]
    [contain-intrinsic-block-size:auto_calc(2*var(--space-22))] [overflow-clip-margin:var(--space-6)]
    [@container_aqua_(height_<_700px)]:min-h-[1.6em] [&_time]:whitespace-nowrap flex items-center gap-(--space-em-68) min-h-[clamp(1.6em,3.2cqh,2em)]
    my-(--space-4) [&_.aq-icon]:w-[1.6em] [&>button]:opacity-0 [&_button[aria-expanded=true]]:opacity-100
    [&:is(:hover,:focus-within)_button]:opacity-100 @max-[840px]/aqua:gap-(--space-em-38)
    [&_button_svg]:block [&_button:is(:hover,:focus-visible)]:text-(--field-focus)
    [@media_(hover:none)]:[&_button]:opacity-100 @max-[535px]/aqua:[&_time]:hidden
    @max-[535px]/aqua:m-[0.28em_0] pointer-coarse:[&&]:my-0 [@container_aqua_(height_<_525px)]:[&_.aq-icon]:w-[1.45em]`,
  quote: `aq-quote text-[length:var(--type-scale-90)] p-[var(--space-em-20)_var(--space-em-60)]
    rounded-(--radius-relative-65)
    [box-shadow:inset_0_1px_2px_var(--lounge-inset),0_1px_var(--lounge-highlight)]
    py-(--space-2)
    pe-(--space-4) gap-(--space-4) items-center text-(--lounge-quote) [background:var(--raised)] flex
    justify-between col-span-full [&_span]:whitespace-nowrap [&_span]:overflow-hidden
    [&_span]:text-ellipsis`,
  compose: `aq-compose pointer-coarse:[&_input]:transform-gpu grid grid-cols-[minmax(0,1fr)_auto_auto] gap-(--space-em-45) items-center
    [background:var(--stripe),var(--lounge-panel)] p-[var(--space-em-40)_var(--space-em-60)]
    [border-top:1px_solid_var(--lounge-panel)]
    @max-[535px]/aqua:gap-(--space-em-30) @max-[535px]/aqua:p-(--space-em-35)
    [@container_aqua_(height_<_340px)]:py-(--space-em-15) pointer-coarse:[&&]:py-0 pointer-coarse:[&&]:gap-y-0`,
  shade: `aq-shade absolute inset-0 z-3 grid grid-cols-1 grid-rows-1 place-items-center
    [background:var(--lounge-scrim)]`,
  viewport: "aq-viewport absolute inset-0 p-[var(--aq-bezel)_var(--aq-bezel)_var(--rail-bottom)]",
  rail: `aq-rail justify-self-end handheld:justify-self-stretch gap-(--space-8) flex items-center justify-end py-[var(--space-4)_0]
    min-h-[calc(var(--toolbar-control-height)_+_var(--space-8))] [&>div]:flex
    [&>.browser-rail-keys]:hidden flex-wrap pointer-coarse:pr-(--space-24) handheld:[&>.browser-rail-keys]:flex
    handheld:[&>.browser-rail-keys]:me-auto`,
  fullscreenRail: `absolute z-4 top-(--space-8) inset-x-(--space-8) flex flex-wrap items-center gap-(--space-8)
    pointer-events-none [&>div]:pointer-events-auto [&>div]:flex
    [&>.browser-rail-keys]:hidden handheld:[&>.browser-rail-keys]:flex [&>.browser-rail-keys]:order-last
    data-collapsed:[&>div:not(:first-child,.browser-rail-keys)]:hidden
    data-collapsed:[&:not(:has(textarea:focus))>.browser-rail-keys_button]:hidden`,
  keyFeedback: `aq-key-feedback absolute bottom-(--space-8) left-(--space-8) [background:var(--lounge-video)]
    text-(--lounge-video-ink) p-[var(--space-4)_var(--space-8)] rounded-md pointer-events-none`,
  floatArea: "aq-float-area absolute inset-[clamp(5px,1.4cqh,14px)] pointer-events-none",
  floatSlot: `aq-float-slot absolute w-[min(100%,clamp(265px,33cqw,390px))] h-[min(100%,clamp(320px,72cqh,560px))]
    [container-type:size]`,
  float: `aq-float relative text-[length:var(--type-body)] flex flex-col [&>.aq-content]:flex-none pointer-events-auto
    h-[calc(100%_*_var(--aq-extension))] rounded-(--radius-relative-70)
    overflow-hidden`,
  browser: `aq-browser h-full min-w-0 [background:var(--lounge-video)] min-h-0 [&_video]:w-full [&_video]:h-full
    [&_video]:object-contain [&_video]:block`,
  dialogMount: `aq-dialog-mount absolute inset-0 z-3
    motion-safe:[transition:opacity_var(--duration-picker-item)_ease-out]
    motion-safe:[&_.aq-sheet]:[transition:transform_var(--duration-picker-item)_var(--ease-control)]
    motion-safe:[&[inert]]:opacity-0
    motion-safe:[&[inert]_.aq-sheet]:[transform:translateY(var(--space-8))] motion-safe:starting:opacity-0
    motion-safe:starting:[&_.aq-sheet]:[transform:translateY(var(--space-8))]`,
  replyMount: `aq-reply-mount col-span-full grid grid-rows-[1fr] min-w-0 overflow-clip [&>.aq-quote]:min-h-0
    [&>.aq-quote]:min-w-0 [&[inert]]:grid-rows-[0fr] [&[inert]]:mb-[-0.45em]
    motion-safe:[transition:grid-template-rows_var(--duration-notice)_var(--ease-control),margin-bottom_var(--duration-notice)_var(--ease-control)]
    motion-safe:starting:grid-rows-[0fr] motion-safe:starting:mb-[-0.45em]`,
}
