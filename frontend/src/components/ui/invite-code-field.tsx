import { Field } from './field'
import { Input } from './input'
import { CopyCodeButton } from './copy-code-button'

export function InviteCodeField({ code }: { code: string }) {
  return <div className="flex min-w-0 items-end gap-1.5">
    <Field label="Invite code" className="flex-1 text-xs"><Input value={code} readOnly /></Field>
    <CopyCodeButton key={code} value={code} />
  </div>
}
