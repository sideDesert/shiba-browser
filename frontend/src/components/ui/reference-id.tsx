import { CopyCodeButton } from './copy-code-button'

export function ReferenceID({ label, value, copyLabel = label, className = '' }: {
  label: string
  value: string
  copyLabel?: string
  className?: string
}) {
  return <div className={'inline-grid min-w-0 max-w-full grid-cols-[auto_minmax(0,auto)] items-center gap-x-1 text-xs [&>[role=status]:not(.sr-only)]:col-span-full ' + className}>
    <span className="whitespace-nowrap text-(--muted)">{label}</span>
    <CopyCodeButton variant="reference" referenceLabel={copyLabel} value={value} />
  </div>
}
