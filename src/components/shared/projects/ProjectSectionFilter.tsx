import { Filter } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface ProjectSectionFilterOption {
  /** Empty value means no filter. */
  value: string
  label: string
}

/** Compact status/type dropdown filter following the shared table filter pattern. */
export function ProjectSectionFilter({ dropdownLabel, options, value, onChange }: {
  dropdownLabel: string
  options: Array<ProjectSectionFilterOption>
  value: string
  onChange: (value: string) => void
}) {
  const hasActiveFilter = value !== ''
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" size="sm" className="relative h-9">
          <Filter className="size-4" />
          Filter
          {hasActiveFilter ? <span className="absolute -right-1 -top-1 size-2 rounded-full bg-brand-600" /> : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>{dropdownLabel}</DropdownMenuLabel>
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={option.value === value}
            onCheckedChange={() => onChange(option.value)}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
        {hasActiveFilter ? (
          <>
            <DropdownMenuSeparator />
            <Button type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={() => onChange('')}>
              Clear filters
            </Button>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
