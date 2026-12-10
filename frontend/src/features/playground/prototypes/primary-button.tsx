import { useState } from 'react'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { Input } from '@ui-sdk/react/input'
import { TicketButton } from '../../../shared/ui/ticket-button'

export const title = 'Primary button'

export function Preview() {
  const [label, setLabel] = useState('Continue')
  const [disabled, setDisabled] = useState(false)
  const [activations, setActivations] = useState(0)

  return (
    <div className="specimen grid grid-cols-[minmax(0,_1fr)_minmax(180px,_30%)] [border-top:1px_solid_var(--rim)]
        [@media(max-width:580px)]:grid-cols-[minmax(0,_1fr)]">
      <div className="specimen-stage relative grid min-h-[270px] place-items-center p-[40px_24px]
        [background-color:color-mix(in_srgb,_var(--workbench)_94%,_var(--secondary))]
        [background-image:radial-gradient(var(--rim)_0.8px,_transparent_0.8px)] [background-size:12px_12px]
        [@media(max-width:580px)]:min-h-[190px]">
        <form
          className="specimen-button w-[min(240px,_100%)] min-w-0 [overflow-wrap:anywhere]"
          onSubmit={(event) => {
            event.preventDefault()
            if (!disabled) setActivations(count => count + 1)
          }}
        >
          <TicketButton disabled={disabled}>{label.trim() || 'Continue'}</TicketButton>
        </form>
        <output className="specimen-readout absolute inset-[auto_auto_10px_14px] [color:var(--muted)] [background:var(--workbench)]
        text-[12px] tabular-nums">Activations: {activations}</output>
      </div>
      <section aria-label="Prototype controls" className="specimen-controls [border-inline-start:1px_solid_var(--rim)] p-[18px] text-[14px] [&_input]:w-full
        [&_input]:min-w-0 [@media(max-width:580px)]:[border-inline-start:0]
        [@media(max-width:580px)]:[border-top:1px_solid_var(--rim)]">
        <h2 className="mb-4 font-semibold">Controls</h2>
        <Field className="grid gap-1.5">
          <FieldLabel>Button label</FieldLabel>
          <Input value={label} onValueChange={setLabel} />
        </Field>
        <label className="mt-4 inline-flex items-center gap-2">
          <Checkbox checked={disabled} onCheckedChange={checked => setDisabled(checked === true)}>
            <CheckboxIndicator />
          </Checkbox>
          Disabled
        </label>
      </section>
    </div>
  )
}
