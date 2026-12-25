import { PersonRow } from '../src/components/ui/person-row'
import { MessageLog } from '../src/components/ui/message-log'
import { AppBase } from '../src/components/ui/app-base'
import { OsTooltip, OsTooltipRail } from '../src/components/ui/os-tooltip'
import { Skylark } from '../src/components/ui/hibari-logo'
import { Tabs, TabsList, TabsPanel, TabsTab } from '../src/components/ui/tabs'
import { Button } from '../src/components/ui/button'
import { createRoot } from 'react-dom/client'
import { InfoCircleIcon } from '@solar-icons/react/linear'
import { AnalogButton } from '../src/components/ui/analog-button'
import { AnalogSlider } from '../src/components/ui/analog-slider'
import { GlyphScreen } from '../src/components/ui/glyph-screen'
import { GlyphInput } from '../src/components/ui/glyph-input'
import { GlyphPortrait } from '../src/components/ui/glyph-portrait'
import { GlyphText } from '../src/components/ui/glyph-text'
import { Toggle } from '../src/components/ui/toggle'
import { BrandMark } from '../src/components/ui/brand-mark'
import { Checkbox } from '../src/components/ui/checkbox'
import { CountBadge } from '../src/components/ui/count-badge'
import { Feedback } from '../src/components/ui/feedback'
import { IconTooltipButton } from '../src/components/ui/icon-tooltip-button'
import { Input } from '../src/components/ui/input'
import { SearchField } from '../src/components/ui/search-field'
import { InviteCodeField } from '../src/components/ui/invite-code-field'
import { InviteQR } from '../src/components/ui/invite-qr'
import { PersonRowsSkeleton } from '../src/components/ui/person-rows-skeleton'
import { PhotoInput } from '../src/components/ui/photo-input'
import { TicketButton } from '../src/components/ui/ticket-button'
import { ActionBar } from '../src/features/desktop/action-bar'
import { toast } from '../src/components/ui/toast'

const noop = () => {}
const icon = <InfoCircleIcon size={18} />
function Samples({ state }: { state: string }) {
  switch (state) {
    case 'hardware':
      return (
        <>
          <GlyphScreen><div style={{ width: 96 }}><GlyphPortrait alt="Profile" /></div></GlyphScreen>
          <GlyphScreen><GlyphText>Bellweather</GlyphText></GlyphScreen>
          <GlyphScreen><GlyphInput aria-label="Display name" defaultValue="Rowan" /></GlyphScreen>
          <div style={{ width: 64 }}>
            <OsTooltipRail placement="top">
              <OsTooltip label="Settings"><AppBase size="bay" label="Settings"><Skylark variant="badge" /></AppBase></OsTooltip>
            </OsTooltipRail>
          </div>
          <AnalogButton light="amber" label="Information">{icon}</AnalogButton>
          <AnalogSlider label="Volume" defaultValue={60} />
          <Toggle defaultPressed>Monitor</Toggle>
        </>
      )
    case 'account':
      return (
        <>
          <BrandMark size="large" />
          <CountBadge count={12} />
          <Checkbox defaultChecked>Notifications</Checkbox>
          <PhotoInput label="Profile picture" onFileChange={noop} onInvalidFile={noop} />
          <Feedback>Picture saved</Feedback>
          <TicketButton>Continue</TicketButton>
        </>
      )
    case 'directory':
      return (
        <>
          <InviteCodeField code="SHIBA42" />
          <InviteQR url="https://example.com" title="Room QR code" size="thumbnail">
            Join room
          </InviteQR>
          <MessageLog label="Messages">Hello</MessageLog>
          <ul><PersonRow person={{ name: 'Aya' }} /></ul>
          <PersonRowsSkeleton label="Loading people" count={2} />
        </>
      )
    case 'upload':
      return <PhotoInput overlay label="Upload photo" onFileChange={noop} onInvalidFile={noop} />
    case 'choices':
      return (
        <>
          <Tabs defaultValue="members">
            <TabsList aria-label="Room details">
              <TabsTab value="members">Members</TabsTab>
              <TabsTab value="invite">Invite</TabsTab>
            </TabsList>
            <TabsPanel value="members">People</TabsPanel>
            <TabsPanel value="invite">Invite code</TabsPanel>
          </Tabs>
        </>
      )
    case 'tooltip':
      return (
        <div>
          <IconTooltipButton aria-label="More information" tooltipSide="bottom">
            {icon}
          </IconTooltipButton>
        </div>
      )
    case 'toast':
      return (
        <>
          <Button variant="unstyled" onClick={() => toast.info('Saved', { duration: 60000 })}>
            Notify
          </Button>
          <ActionBar title="LOUNGE" value={() => ''} volume={50} onVolumeChange={() => {}} powered onPowerChange={() => {}} />
        </>
      )
    default:
      return (
        <>
          <Input aria-label="Standalone" placeholder="Standalone" />
          <SearchField aria-label="Search" value="" onValueChange={noop} />
        </>
      )
  }
}
const root = createRoot(document.querySelector('main')!)
Object.assign(window, { renderAuditSample: (state: string) => root.render(<Samples key={state} state={state} />) })
