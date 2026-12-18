import { Tabs, TabsList, TabsPanel, TabsTab } from '../src/components/ui/tabs'
import { Select } from '../src/components/ui/select'
import { Button } from '../src/components/ui/button'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { InfoCircleIcon } from '@solar-icons/react/linear'
import { BrandMark } from '../src/components/ui/brand-mark'
import { Checkbox } from '../src/components/ui/checkbox'
import { CountBadge } from '../src/components/ui/count-badge'
import { Clock } from '../src/components/ui/clock'
import { CommandPalette } from '../src/components/ui/command-palette'
import { Feedback } from '../src/components/ui/feedback'
import { IconTooltipButton } from '../src/components/ui/icon-tooltip-button'
import { Input } from '../src/components/ui/input'
import { SearchField } from '../src/components/ui/search-field'
import { InviteCodeField } from '../src/components/ui/invite-code-field'
import { InviteQR } from '../src/components/ui/invite-qr'
import { MenuBar, MenuSection, MenuItem } from '../src/components/ui/menu'
import { PageNavigation } from '../src/components/ui/pagination'
import { PersonRowsSkeleton } from '../src/components/ui/person-rows-skeleton'
import { PhotoInput } from '../src/components/ui/photo-input'
import { InfoPopover } from '../src/components/ui/popover'
import { ReferenceID } from '../src/components/ui/reference-id'
import { SplitPane } from '../src/components/ui/split-pane'
import { TicketButton } from '../src/components/ui/ticket-button'
import { AppToasts, toast } from '../src/components/ui/toast'

const noop = () => {}
const icon = <InfoCircleIcon size={18} />
function Samples({ state }: { state: string }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(2)
  switch (state) {
    case 'account':
      return (
        <>
          <BrandMark size="large" />
          <Clock />
          <CountBadge count={12} />
          <Checkbox defaultChecked>Notifications</Checkbox>
          <PhotoInput label="Profile picture" onFileChange={noop} onInvalidFile={noop} />
          <Feedback>Picture saved</Feedback>
          <ReferenceID label="Account ID" value="123456" />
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
          <PersonRowsSkeleton label="Loading people" count={2} />
          <PageNavigation label="Rooms" page={page} pageCount={3} onPageChange={setPage} />
          <div style={{ height: 90 }}>
            <SplitPane
              primaryClassName=""
              secondaryClassName=""
              dividerLabel="Resize details"
              secondaryId="details"
              secondary={<span>Details</span>}
              secondarySize={{ initial: '40%', min: '20%', max: '70%' }}
            >
              People
            </SplitPane>
          </div>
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
          <Select
            aria-label="Visibility"
            options={{ public: 'Public', private: 'Private' }}
            value="public"
            onValueChange={noop}
          />
        </>
      )
    case 'command':
      return (
        <CommandPalette
          title="Find commands"
          searchLabel="Command search"
          icon={icon}
          emptyMessage="No matches"
          shortcut="Mod+K"
          items={[{ value: 'info', label: 'Information', icon, onSelect: noop }]}
        />
      )
    case 'menu':
      return (
        <MenuBar label="Actions">
          <MenuSection label="File">
            <MenuItem>Open</MenuItem>
          </MenuSection>
        </MenuBar>
      )
    case 'popover':
      return (
        <InfoPopover label="Show details" title="Details" icon={icon} open={open} onOpenChange={setOpen}>
          Room details
        </InfoPopover>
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
          <AppToasts />
        </>
      )
    default:
      return (
        <>
          <Input aria-label="Standalone" placeholder="Standalone" />
          <SearchField aria-label="Search" value="" onValueChange={noop} />
          <Input
            aria-label="Composer"
            placeholder="Composer"
            multiline
            trailingAction={<Button variant="unstyled">Send</Button>}
          />
        </>
      )
  }
}
const root = createRoot(document.querySelector('main')!)
Object.assign(window, { renderAuditSample: (state: string) => root.render(<Samples key={state} state={state} />) })
