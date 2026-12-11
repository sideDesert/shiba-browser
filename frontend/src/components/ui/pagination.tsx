import { Pagination, PaginationItem, PaginationList, PaginationNext, PaginationPrevious } from '@ui-sdk/react/pagination'
import { AltArrowLeftIcon, AltArrowRightIcon } from '@solar-icons/react/linear'
import { Button } from './button'
import './pagination.css'

type PageNavigationProps = {
  label: string
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  compact?: { previousLabel: string; nextLabel: string }
}

export function PageNavigation({ label, page, pageCount, onPageChange, compact }: PageNavigationProps) {
  if (pageCount <= 1) return null
  const count = 'Page ' + page + ' of ' + pageCount
  const stepButton = (disabled: boolean) => compact ? <Button iconOnly variant="ghost" disabled={disabled} /> : <Button />
  return <Pagination className="shiba-pagination" aria-label={label} data-compact={compact ? true : undefined}
    page={page} pageCount={pageCount} onPageChange={onPageChange}>
    <PaginationList>
      <PaginationItem>
        <PaginationPrevious render={stepButton(page === 1)} aria-label={compact && compact.previousLabel}>
          {compact ? <AltArrowLeftIcon size={16} aria-hidden="true" /> : 'Previous'}
        </PaginationPrevious>
      </PaginationItem>
      <PaginationItem aria-live="polite">
        {compact ? <>
          <span className="sr-only">{count}</span>
          <span aria-hidden="true">{String(page).padStart(2, '0')} / {String(pageCount).padStart(2, '0')}</span>
        </> : count}
      </PaginationItem>
      <PaginationItem>
        <PaginationNext render={stepButton(page === pageCount)} aria-label={compact && compact.nextLabel}>
          {compact ? <AltArrowRightIcon size={16} aria-hidden="true" /> : 'Next'}
        </PaginationNext>
      </PaginationItem>
    </PaginationList>
  </Pagination>
}
