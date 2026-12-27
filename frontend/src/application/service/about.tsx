import { settingsTarget } from '../../components/ui/settings-target'
import { ServiceKey, Stepper, ServiceMenu } from './selection-label'
import { tubeCenter } from './service-classes'
import { useState, type Ref } from 'react'
import { AltArrowRightIcon } from '@solar-icons/react/linear'
import navigation from './settings-navigation.json'
import { GlyphText } from '../../components/ui/glyph-text'
import { Skylark } from '../../components/ui/hibari-logo'
import { schematic } from './instruments'
import gate from '../modern-shift.webp'

const about = navigation.tabs.find(tab => tab.id === 'about')!
const manual = about.subsections[0]
const pages = [
  ['THE FIRST SCREENING', 'A MECHANIC TURNED A FACTORY CAMERA TOWARD THE CUP FINAL.', 'BY HALF-TIME ELEVEN GARAGES WERE WATCHING.'],
  ['RESONANT STONE', 'SWITCH OFF. DUST THE MOUNT WITH A DRY BRUSH.', 'IF YOU HEAR MUSIC AFTER SHUTDOWN LET IT FINISH.'],
  ['HIBARI MOTORWORKS', 'ORIGINAL PRICE', '89,800 YEN', 'RETURN TO', '11 WORKS ROAD', 'BELLWEATHER'],
  ['MIKA SENO / 2026', 'THE FACTORY DOG GAVE SHIBA ITS NAME.', 'HIS GATE PASS READS', 'YEAR OF MANUFACTURE', 'ASK HIM.'],
]

const illustration = 'manual-illustration mr-[6cqw] grid justify-items-center gap-[2cqw] [&>svg]:h-auto [&>svg]:manual-halftone [&>svg]:[filter:drop-shadow(0_0_.45cqw_currentColor)]'

export function Plate({ index }: { index: number }) {
  if (index === 0) return schematic
  if (index === 1) return <svg className="manual-stone matrix-mask [filter:drop-shadow(0_0_.24cqw_currentColor)] max-h-full w-[86%] [stroke-width:1.5]" viewBox="0 0 200 200" fill="none" stroke="currentColor" aria-hidden="true">
    <ellipse cx="100" cy="161" rx="71" ry="19" />
    <ellipse cx="100" cy="161" rx="56" ry="13" />
    <path d="M29 161v10a71 19 0 0 0 142 0v-10M55 117l8-55 48-45 28 38 9 57-39 29-36-5zM63 62l29 14 47-21M111 17L92 76l17 65M55 117l42-12 51 7M73 136l24-31" />
    <path strokeDasharray="3 3" d="M73 136v24M109 141v27M148 112v48M92 76l-48 9H8M131 65l33-28h26"/>
    {Array.from({ length: 8 }, (_, i) => <path key={i} d="M66 69l22 11" transform={'translate(' + -i + ' ' + i * 4 + ')'} />)}
  </svg>
  if (index === 2) return <figure className={`${illustration} [border:.23cqw_dotted] p-[3cqw] [--pitch:.275cqw]`}>
    <Skylark variant="badge" />
    <GlyphText>HIBARI MOTORWORKS</GlyphText>
    <GlyphText>SHIBA II</GlyphText>
    <GlyphText>S/N A2810376</GlyphText>
  </figure>
  return <figure className="mr-[6cqw] grid justify-items-center gap-[2cqw]">
    <div className="gate-print manual-halftone w-full aspect-5/4 [background:var(--ink)] [filter:contrast(1.45)]" role="img" aria-label="A Shiba wearing a brass star at the Bellweather works gate">
      <div className="size-full [mask-mode:luminance] [mask-size:300%] [mask-position:84%_59%] [background:currentColor]" style={{ maskImage: 'url(' + gate + ')' }} />
    </div>
    <GlyphText>WORKS GATE / 2026</GlyphText>
  </figure>
}

export function About({ manual: reading, open, panel }: {
  manual: boolean; open: () => void; panel: Ref<HTMLDivElement>
}) {
  const [index, setIndex] = useState(0)
  const turn = (step: number) => setIndex(current => (current + step + pages.length) % pages.length)
  return <div ref={panel} className={`
    ${tubeCenter} service-about handheld:[&_.schematic_foreignObject]:hidden [&_.tube-menu:has(.manual-pager)]:h-full [--pitch:.3cqw] [&_:is(button,a)>svg]:w-[3.8cqw] [&_:is(button,a)>svg]:h-auto`} onKeyDown={event => {
    if (!reading || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    turn(event.key === 'ArrowLeft' ? -1 : 1)
  }}>
    {reading ? <Plate index={index} /> : <figure className={illustration}>
      <Skylark variant="badge" />
      <GlyphText>HIBARI MOTORWORKS</GlyphText>
      <GlyphText>BELLWEATHER</GlyphText>
    </figure>}
    <ServiceMenu title={reading ? manual.label : 'About'}>
      {reading ? <>
        <div key={index} className="manual-copy grid handheld:overscroll-contain gap-[1.8cqw] py-[1.5cqw] [--pitch:.265cqw] overflow-y-auto content-start [&_p]:flex [&_p]:flex-wrap [&_p]:gap-[1.05cqw_1.25cqw]" aria-live="polite">
          <GlyphText emphasis="peak">{manual.contents[index].toUpperCase()}</GlyphText>
          {pages[index].map(line => <p key={line} aria-label={line}>
            {line.split(' ').map((word, i) => <GlyphText key={i}>{word}</GlyphText>)}
          </p>)}
        </div>
        <div className="manual-pager flex justify-between items-center [border-top:.23cqw_dotted] pt-[1.4cqw] text-inherit [&_button>svg]:max-w-full">
          <Stepper field="page" change={turn} current>
            <GlyphText>{'0' + (index + 1) + ' / 0' + pages.length}</GlyphText>
          </Stepper>
        </div>
      </> : <div className="about-record handheld:overflow-y-auto handheld:overscroll-contain handheld:gap-[1.5cqw] [&_button>.glyph-text:first-child]:[--pitch:.5cqw] [&_button>svg]:[grid-area:1/2/3/3] grid gap-[2.4cqw] py-[1.5cqw]">
        <ServiceKey aria-label="Shiba II household manual" onClick={open}>
          <GlyphText emphasis="peak">SHIBA II</GlyphText>
          <GlyphText>HOUSEHOLD MANUAL</GlyphText>
          <AltArrowRightIcon />
        </ServiceKey>
        <GlyphText>S/N A2810376</GlyphText>
        <GlyphText>{'BUILD ' + (import.meta.env.SHIBA_REVISION ?? 'local').toUpperCase()}</GlyphText>
        <a className={`${settingsTarget} flex items-center justify-between text-inherit pt-[1.4cqw] [border-top:.23cqw_dotted]`} href="https://github.com/sideDesert/shiba-browser/issues" target="_blank" rel="noreferrer">
          <GlyphText emphasis="peak">SUPPORT</GlyphText><AltArrowRightIcon />
        </a>
      </div>}
    </ServiceMenu>
  </div>
}
