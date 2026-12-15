import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  SkipForward,
  Upload,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useCategories } from '@/hooks/useCategories'
import {
  useCommitInventoryWorkbookImport,
  useDownloadInventoryImportErrors,
  useInventoryImportJob,
  useInventoryImportRows,
  useInventoryImportSourceRows,
  usePreviewInventoryWorkbookImport,
  useRetryInventoryWorkbookImport,
  useUploadInventoryImportImages,
  useUploadInventoryWorkbookImport,
} from '@/hooks/useInventoryWorkbookImport'
import { getErrorMessage } from '@/lib/errors'
import { getPageSessionStorage, readPageSessionState, removePageSessionState, writePageSessionState } from '@/lib/pageSessionState'
import { prepareWorkbookUpload } from '@/lib/inventoryGrid/import/prepareWorkbookUpload'
import type { PreparedImageUploadEntry } from '@/lib/inventoryGrid/import/prepareWorkbookUpload'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import type {
  ImportField,
  ImportPreviewRequest,
  ImportPreviewSummary,
  ImportRowStatus,
  UploadInventoryWorkbookImportResult,
  UploadedSheet,
} from '@/types/inventoryWorkbookImport'

type MappingChoice =
  | { mode: 'skip' }
  | { mode: 'column'; columnIndex: number }
  | { mode: 'constant'; value: string }

interface SheetState {
  included: boolean
  headerRowIndex: number
  categoryMode: 'existing' | 'new'
  categoryId: string
  newCategoryName: string
  mappings: Record<ImportField, MappingChoice>
  visibleFields: ImportField[]
  priceFormat: 'plain' | 'currency'
  nameFallbackColumnIndex: number
  /** Columns that contain embedded pictures (not URLs) in this sheet. */
  embeddedPhotoColumns?: number[]
  embeddedPhotoCount?: number
}

interface EmbeddedPhotoInfo {
  columns: number[]
  count: number
}

interface FieldDefinition {
  key: ImportField
  label: string
  required: boolean
  constantAllowed: boolean
  constantType: 'text' | 'number' | 'integer' | 'boolean' | 'enum'
  maxDecimals?: number
}

const FIELDS: FieldDefinition[] = [
  { key: 'sku', label: 'SKU', required: true, constantAllowed: false, constantType: 'text' },
  { key: 'name', label: 'Name', required: true, constantAllowed: false, constantType: 'text' },
  { key: 'latinName', label: 'Latin Name', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'potSize', label: 'Pot Size', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'height', label: 'Height', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'unitOfMeasure', label: 'Unit of Measure', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'shape', label: 'Shape', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'origin', label: 'Origin', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'colorType', label: 'Color Type', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'variety', label: 'Variety', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'grade', label: 'Grade', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'potType', label: 'Pot Type', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'supplierName', label: 'Supplier', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'description', label: 'Description', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'shortDescription', label: 'Short Description', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'price', label: 'Price', required: true, constantAllowed: true, constantType: 'number', maxDecimals: 2 },
  { key: 'salePrice', label: 'Sale Price', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 2 },
  { key: 'costPrice', label: 'Cost Price', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 4 },
  { key: 'sellingPrice', label: 'Selling Price', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 4 },
  { key: 'totalQuantity', label: 'Total Qty', required: true, constantAllowed: true, constantType: 'number', maxDecimals: 3 },
  { key: 'lowStockAmount', label: 'Low Stock Amount', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 3 },
  { key: 'backordersAllowed', label: 'Allow Backorders', required: false, constantAllowed: true, constantType: 'boolean' },
  { key: 'published', label: 'Published', required: false, constantAllowed: true, constantType: 'boolean' },
  { key: 'featured', label: 'Featured', required: false, constantAllowed: true, constantType: 'boolean' },
  { key: 'catalogVisibility', label: 'Catalog Visibility', required: false, constantAllowed: true, constantType: 'enum' },
  { key: 'tags', label: 'Tags', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'brand', label: 'Brand', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'weightKg', label: 'Weight (kg)', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 3 },
  { key: 'lengthCm', label: 'Length (cm)', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 2 },
  { key: 'widthCm', label: 'Width (cm)', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 2 },
  { key: 'heightCm', label: 'Height (cm)', required: false, constantAllowed: true, constantType: 'number', maxDecimals: 2 },
  { key: 'position', label: 'Position', required: false, constantAllowed: true, constantType: 'integer' },
  { key: 'allowReviews', label: 'Allow Reviews', required: false, constantAllowed: true, constantType: 'boolean' },
  { key: 'purchaseNote', label: 'Purchase Note', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'shippingClass', label: 'Shipping Class', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'imageUrl', label: 'Image URL (URLs only)', required: false, constantAllowed: true, constantType: 'text' },
]

const CORE_FIELD_KEYS: ImportField[] = ['sku', 'name', 'latinName', 'potSize', 'height', 'price', 'totalQuantity', 'imageUrl', 'published']

const HEADER_ALIASES: Record<ImportField, string[]> = {
  sku: ['sku', 'item code'], name: ['name', 'common name'], latinName: ['latin name'], potSize: ['pot size', 'pot size (cm/l)'],
  height: ['height', 'plant height (cm)', 'total plant height (cm)'], unitOfMeasure: ['unit of measure'], shape: ['shape'],
  origin: ['origin', 'origin (local/imported/nursery)'], colorType: ['color type'], variety: ['variety'], grade: ['grade'],
  potType: ['pot type'], supplierName: ['supplier', 'supplier / source'], description: ['description'], shortDescription: ['short description'],
  price: ['price', 'selling price (qr)'], salePrice: ['sale price'], costPrice: ['cost price', 'purchase cost (qr)'], sellingPrice: ['selling price'],
  totalQuantity: ['total qty', 'total quantity', 'qty available'], lowStockAmount: ['low stock amount'], backordersAllowed: ['allow backorders'],
  published: ['published'], featured: ['featured'], catalogVisibility: ['catalog visibility'], tags: ['tags'], brand: ['brand'],
  weightKg: ['weight (kg)'], lengthCm: ['length (cm)'], widthCm: ['width (cm)'], heightCm: ['height (cm)'], position: ['position'],
  allowReviews: ['allow reviews'], purchaseNote: ['purchase note'], shippingClass: ['shipping class'], imageUrl: ['image', 'image url'],
}

const normalizeHeader = (value: string) => value.trim().toLowerCase()

const findColumnByHeader = (sheet: UploadedSheet, aliases: string[]) =>
  sheet.columns.find((column) => aliases.includes(normalizeHeader(column.header)))

const detectNameFallback = (sheet: UploadedSheet, mappings: Record<ImportField, MappingChoice>): number => {
  const nameChoice = mappings.name
  const nameColumn =
    nameChoice.mode === 'column' ? sheet.columns.find((column) => column.index === nameChoice.columnIndex) : undefined
  const latinColumn = findColumnByHeader(sheet, ['latin name'])

  // Common Name is often blank in nursery sheets; Latin Name is the reliable
  // fallback, but only when the user has actually mapped Common Name.
  return nameColumn && normalizeHeader(nameColumn.header) === 'common name' && latinColumn ? latinColumn.index : 0
}

const detectPriceFormat = (sheet: UploadedSheet, mappings: Record<ImportField, MappingChoice>): 'plain' | 'currency' => {
  const priceChoice = mappings.price
  if (priceChoice.mode !== 'column') {
    return 'plain'
  }

  const column = sheet.columns.find((candidate) => candidate.index === priceChoice.columnIndex)
  if (!column) {
    return 'plain'
  }

  if (/\b(?:qr|qar|sar|aed|usd|currency)\b/i.test(column.header)) {
    return 'currency'
  }

  const sample = sheet.sampleRows
    .flatMap((row) => row.cells)
    .find((cell) => cell.column === priceChoice.columnIndex && cell.type === 'string')
  return sample && typeof sample.value === 'string' && /[\p{L}$€£]/u.test(sample.value) && /\d/.test(sample.value)
    ? 'currency'
    : 'plain'
}

const formatBytes = (bytes: number) => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${bytes} bytes`
}

const makeDefaultMappings = (
  sheet: UploadedSheet,
  embeddedPhotoColumns: number[] = [],
): Record<ImportField, MappingChoice> => {
  const mappings = {} as Record<ImportField, MappingChoice>

  for (const definition of FIELDS) {
    const aliases = HEADER_ALIASES[definition.key]
    const column = sheet.columns.find((candidate) => aliases.includes(normalizeHeader(candidate.header)))
    // A column holding embedded pictures is not a value source for any field.
    const usable = column && !embeddedPhotoColumns.includes(column.index)
    mappings[definition.key] = usable ? { mode: 'column', columnIndex: column.index } : { mode: 'skip' }
  }

  // New products start unpublished unless the sheet explicitly maps/sets it.
  if (mappings.published.mode === 'skip') {
    mappings.published = { mode: 'constant', value: 'false' }
  }
  return mappings
}

const makeSheetState = (
  sheet: UploadedSheet,
  categories: Array<{ id: string; name: string }>,
  embeddedPhotos?: EmbeddedPhotoInfo,
): SheetState => {
  const exactCategory = categories.find((category) => category.name.trim().toLowerCase() === sheet.name.trim().toLowerCase())
  const embeddedPhotoColumns = embeddedPhotos?.columns ?? []
  const mappings = makeDefaultMappings(sheet, embeddedPhotoColumns)

  return {
    included: !sheet.hidden && sheet.nonEmptyRowCount > 0,
    headerRowIndex: 1,
    categoryMode: exactCategory ? 'existing' : 'new',
    categoryId: exactCategory?.id ?? '',
    newCategoryName: sheet.name,
    mappings,
    visibleFields: CORE_FIELD_KEYS,
    priceFormat: detectPriceFormat(sheet, mappings),
    nameFallbackColumnIndex: detectNameFallback(sheet, mappings),
    embeddedPhotoColumns,
    embeddedPhotoCount: embeddedPhotos?.count ?? 0,
  }
}

const parseConstant = (
  definition: FieldDefinition,
  raw: string,
): { ok: true; value: string | number | boolean } | { ok: false; message: string } => {
  const value = raw.trim()

  if (definition.constantType === 'boolean') {
    if (value === 'true' || value === 'false') {
      return { ok: true, value: value === 'true' }
    }
    return { ok: false, message: 'Use true or false.' }
  }

  if (definition.constantType === 'enum') {
    if (value === 'visible' || value === 'hidden') return { ok: true, value }
    return { ok: false, message: 'Use visible or hidden.' }
  }

  if (definition.constantType === 'number' || definition.constantType === 'integer') {
    const decimalPlaces = definition.maxDecimals ?? 2
    const pattern = definition.constantType === 'integer' ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${decimalPlaces}})?$`)
    if (!pattern.test(value)) {
      return {
        ok: false,
        message:
          definition.constantType === 'integer'
            ? 'Enter a non-negative whole number.'
            : `Enter a non-negative amount with at most ${decimalPlaces} decimals.`,
      }
    }
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, message: 'Enter a non-negative value.' }
    }
    return { ok: true, value: parsed }
  }

  if (definition.key === 'sku' && value.length > 128) {
    return { ok: false, message: 'SKU must be 128 characters or fewer.' }
  }
  if (value.length > 191) {
    return { ok: false, message: 'Value must be 191 characters or fewer.' }
  }
  return { ok: true, value }
}

const buildPreviewRequest = (
  sheets: UploadedSheet[],
  states: Record<number, SheetState>,
): { request?: ImportPreviewRequest; error?: string } => {
  const included = sheets.filter((sheet) => states[sheet.index]?.included)

  if (included.length === 0) {
    return { error: 'Select at least one sheet to import.' }
  }

  const configs: ImportPreviewRequest['sheets'] = []

  for (const sheet of included) {
    const state = states[sheet.index]
    if (!state) {
      return { error: `Sheet "${sheet.name}" has no configuration.` }
    }
    if (!Number.isInteger(state.headerRowIndex) || state.headerRowIndex < 1) {
      return { error: `Sheet "${sheet.name}": enter a header row of 1 or greater.` }
    }
    if (state.categoryMode === 'existing' && !state.categoryId) {
      return { error: `Sheet "${sheet.name}": choose an existing category.` }
    }
    if (state.categoryMode === 'new' && !state.newCategoryName.trim()) {
      return { error: `Sheet "${sheet.name}": enter a name for the new category.` }
    }

    const mappings: ImportPreviewRequest['sheets'][number]['mappings'] = []
    const mappedFields = new Set<ImportField>()

    for (const definition of FIELDS) {
      const choice = state.mappings[definition.key]
      if (choice.mode === 'column') {
        mappings.push({ field: definition.key, source: { columnIndex: choice.columnIndex } })
        mappedFields.add(definition.key)
      } else if (choice.mode === 'constant') {
        const parsed = parseConstant(definition, choice.value)
        if (!parsed.ok) {
          return { error: `Sheet "${sheet.name}" — ${definition.label}: ${parsed.message}` }
        }
        mappings.push({ field: definition.key, source: { constant: parsed.value } })
        mappedFields.add(definition.key)
      }
    }

    for (const definition of FIELDS.filter((field) => field.required)) {
      if (!mappedFields.has(definition.key)) {
        return { error: `Sheet "${sheet.name}": map a column or set a default for ${definition.label}.` }
      }
    }

    configs.push({
      sheetIndex: sheet.index,
      headerRowIndex: state.headerRowIndex,
      category:
        state.categoryMode === 'existing'
          ? { mode: 'existing', categoryId: state.categoryId }
          : { mode: 'new', name: state.newCategoryName.trim() },
      mappings,
      priceFormat: state.priceFormat ?? 'plain',
      nameFallbackColumnIndex: state.nameFallbackColumnIndex || null,
    })
  }

  return { request: { sheets: configs } }
}

const statusTone = (status: ImportRowStatus) => {
  switch (status) {
    case 'CREATE':
    case 'CREATED':
      return 'border-transparent bg-approved-bg text-approved-text'
    case 'DUPLICATE':
    case 'SKIPPED':
      return 'border-transparent bg-surface text-text-secondary'
    case 'INVALID':
    case 'FAILED':
      return 'border-transparent bg-rejected-bg text-rejected-text'
    default:
      return 'border-border text-text-primary'
  }
}

const StatusBadge = ({ status }: { status: ImportRowStatus }) => (
  <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', statusTone(status))}>
    {status}
  </span>
)

const StatTile = ({
  label,
  value,
  icon,
  iconClassName,
  valueClassName,
}: {
  label: string
  value: number
  icon: ReactNode
  iconClassName: string
  valueClassName?: string
}) => (
  <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
    <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md', iconClassName)}>
      {icon}
    </span>
    <div className="min-w-0">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className={cn('text-2xl font-semibold tabular-nums', valueClassName ?? 'text-text-primary')}>{value}</p>
    </div>
  </div>
)

const JOB_STATUS_LABELS: Record<string, string> = {
  QUEUED: 'Queued',
  STAGED: 'Staged',
  READY: 'Ready to import',
  PROCESSING: 'Importing',
  COMPLETED: 'Completed',
  PARTIAL: 'Completed with issues',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
}

const STEPS = [
  { value: 1 as const, label: 'Upload' },
  { value: 2 as const, label: 'Map columns' },
  { value: 3 as const, label: 'Preview' },
  { value: 4 as const, label: 'Import' },
]

const StepHeader = ({ step }: { step: 1 | 2 | 3 | 4 }) => (
  <ol className="flex flex-wrap items-center gap-x-2 gap-y-3 text-sm" aria-label="Import steps">
    {STEPS.map(({ value, label }, index) => {
      const complete = value < step
      const current = value === step
      return (
        <li
          key={value}
          className="flex items-center gap-2"
          aria-current={current ? 'step' : undefined}
        >
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors duration-fast',
              complete && 'border-transparent bg-approved-bg text-approved-text',
              current && 'border-transparent bg-brand-600 text-text-inverse shadow-sm',
              !complete && !current && 'border-border bg-background text-text-secondary',
            )}
            aria-hidden="true"
          >
            {complete ? <Check className="size-3.5" strokeWidth={2.5} /> : value}
          </span>
          <span className={cn('font-medium', current ? 'text-text-primary' : 'text-text-secondary')}>
            <span className="sr-only">{complete ? 'Completed: ' : current ? 'Current: ' : ''}</span>
            {label}
          </span>
          {index < STEPS.length - 1 ? (
            <span
              className={cn('hidden h-px w-6 sm:block', complete ? 'bg-approved-text/40' : 'bg-border')}
              aria-hidden="true"
            />
          ) : null}
        </li>
      )
    })}
  </ol>
)

const MappingRow = ({
  definition,
  sheet,
  choice,
  embeddedPhotoColumns,
  onChange,
}: {
  definition: FieldDefinition
  sheet: UploadedSheet
  choice: MappingChoice
  embeddedPhotoColumns: number[]
  onChange: (next: MappingChoice) => void
}) => {
  const selectValue =
    choice.mode === 'column' ? `column:${choice.columnIndex}` : choice.mode === 'constant' ? 'constant' : 'skip'
  const sampleRow = sheet.sampleRows[0]
  const sample = choice.mode === 'column' ? sampleRow?.cells.find((cell) => cell.column === choice.columnIndex) : undefined

  return (
    <tr className="border-t border-border align-top transition-colors duration-fast hover:bg-surface/60">
      <th scope="row" className="px-3 py-2 text-left font-medium text-text-primary">
        {definition.label}
        {definition.required ? <span className="ml-1 text-error" aria-hidden="true">*</span> : null}
      </th>
      <td className="px-3 py-2">
        <select
          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
          value={selectValue}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'skip') {
              onChange({ mode: 'skip' })
            } else if (value === 'constant') {
              onChange({ mode: 'constant', value: choice.mode === 'constant' ? choice.value : '' })
            } else {
              onChange({ mode: 'column', columnIndex: Number(value.split(':')[1]) })
            }
          }}
          aria-label={`${sheet.name} ${definition.label} source`}
        >
          <option value="skip">Do not import</option>
          {sheet.columns.map((column) => (
            <option key={column.index} value={`column:${column.index}`}>
              {column.letter}
              {column.header ? ` · ${column.header}` : ''}
              {embeddedPhotoColumns.includes(column.index) ? ' · embedded photos' : ''}
            </option>
          ))}
          {definition.constantAllowed ? <option value="constant">Constant / default</option> : null}
        </select>
        {sample && sample.type !== 'empty' ? (
          <p className="mt-1 text-xs text-text-secondary">
            Sample: {String(sample.value ?? sample.error ?? '')}
          </p>
        ) : null}
        {definition.key === 'imageUrl' &&
        embeddedPhotoColumns.length > 0 &&
        (choice.mode !== 'column' || embeddedPhotoColumns.includes(choice.columnIndex)) ? (
          <p
            className={cn(
              'mt-1 text-xs',
              choice.mode === 'column' ? 'text-rejected-text' : 'text-text-secondary',
            )}
          >
            {choice.mode === 'column'
              ? 'This column contains embedded pictures, not URLs. Keep “Do not import”; the photos are attached automatically.'
              : 'Embedded photos are attached to each row automatically. Keep this as “Do not import”.'}
          </p>
        ) : null}
      </td>
      <td className="px-3 py-2">
        {choice.mode === 'constant' ? (
          definition.constantType === 'boolean' || definition.constantType === 'enum' ? (
            <select
              className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
              value={choice.value}
              onChange={(event) => onChange({ mode: 'constant', value: event.target.value })}
              aria-label={`${sheet.name} ${definition.label} constant value`}
            >
              {definition.constantType === 'boolean' ? (
                <><option value="false">false</option><option value="true">true</option></>
              ) : (
                <><option value="visible">visible</option><option value="hidden">hidden</option></>
              )}
            </select>
          ) : (
            <Input
              value={choice.value}
              inputMode={definition.constantType === 'text' ? 'text' : 'decimal'}
              onChange={(event) => onChange({ mode: 'constant', value: event.target.value })}
              aria-label={`${sheet.name} ${definition.label} constant value`}
              placeholder={definition.constantType === 'text' ? 'Value for every row' : '0'}
            />
          )
        ) : (
          <span className="text-xs text-text-secondary">{definition.required ? 'Required' : 'Optional'}</span>
        )}
      </td>
    </tr>
  )
}

const MappingTable = ({
  sheet,
  state,
  onMappingChange,
}: {
  sheet: UploadedSheet
  state: SheetState
  onMappingChange: (field: ImportField, next: MappingChoice) => void
}) => (
  // Resumed sessions from before the field picker retain the core view.
  // Mappings are still preserved and can be re-added without data loss.
  (() => {
    const visibleFields = state.visibleFields ?? CORE_FIELD_KEYS
    return (
  <div className="overflow-x-auto rounded-lg border border-border">
    <table className="w-full min-w-[640px] text-sm">
      <thead className="bg-surface text-left text-xs uppercase tracking-wide text-text-secondary">
        <tr>
          <th scope="col" className="px-3 py-2">Product field</th>
          <th scope="col" className="px-3 py-2">Excel source</th>
          <th scope="col" className="px-3 py-2">Constant / default</th>
        </tr>
      </thead>
      <tbody>
        {FIELDS.filter((definition) => visibleFields.includes(definition.key)).map((definition) => (
          <MappingRow
            key={definition.key}
            definition={definition}
            sheet={sheet}
            choice={state.mappings[definition.key]}
            embeddedPhotoColumns={state.embeddedPhotoColumns ?? []}
            onChange={(next) => onMappingChange(definition.key, next)}
          />
        ))}
      </tbody>
    </table>
  </div>
    )
  })()
)

const EmbeddedPreviewImage = ({ file, remoteUrl, rowIndex }: { file?: File; remoteUrl?: string; rowIndex: number }) => {
  const [localUrl, setLocalUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setLocalUrl(typeof reader.result === 'string' ? reader.result : null)
    reader.readAsDataURL(file)
    return () => reader.abort()
  }, [file])

  const src = file ? localUrl : remoteUrl
  return src ? <img src={src} alt={`Embedded product photo for row ${rowIndex}`} className="size-16 rounded-md object-cover outline outline-1 outline-black/10 dark:outline-white/10" /> : <span className="text-text-secondary">Image unavailable</span>
}

const SampleTable = ({ sheet }: { sheet: UploadedSheet }) => {
  const rows = sheet.sampleRows.length > 0 ? sheet.sampleRows : []
  if (rows.length === 0) {
    return <p className="text-sm text-text-secondary">No sample rows available.</p>
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[640px] text-xs">
        <thead className="bg-surface text-left text-text-secondary">
          <tr>
            <th scope="col" className="px-2 py-1">Row</th>
            {sheet.columns.map((column) => (
              <th key={column.index} scope="col" className="px-2 py-1">
                {column.letter}
                {column.header ? ` · ${column.header}` : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.rowIndex} className="border-t border-border">
              <td className="px-2 py-1 font-mono text-text-secondary">{row.rowIndex}</td>
              {sheet.columns.map((column) => {
                const cell = row.cells.find((candidate) => candidate.column === column.index)
                return (
                  <td key={column.index} className="max-w-[180px] truncate px-2 py-1 text-text-primary">
                    {cell && cell.type !== 'empty' ? String(cell.value ?? cell.error ?? '') : ''}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface StoredWizardState {
  jobId: string
  uploadResult: UploadInventoryWorkbookImportResult
  sheetStates: Record<number, SheetState>
  preview: ImportPreviewSummary | null
  step: 2 | 3
  rowOffset: number
  rowStatus: ImportRowStatus | ''
  previewSheetIndex: number | null
}

const wizardScope = (jobId: string, actorId: string, role: string) => ({
  actorId,
  role,
  route: '/admin/inventory-import',
  entity: `workbook-import:${jobId}`,
})

const readStoredWizardState = (jobId: string, actorId: string, role: string): StoredWizardState | null => {
  const stored = readPageSessionState<StoredWizardState>(getPageSessionStorage(), wizardScope(jobId, actorId, role))
  return stored && stored.jobId === jobId && stored.uploadResult?.job?.id === jobId && Array.isArray(stored.uploadResult.sheets) && stored.sheetStates && typeof stored.sheetStates === 'object'
    ? stored
    : null
}

const writeStoredWizardState = (state: StoredWizardState, actorId: string, role: string): void => {
  writePageSessionState(getPageSessionStorage(), wizardScope(state.jobId, actorId, role), state)
}

const clearStoredWizardState = (jobId: string | null, actorId: string, role: string): void => {
  if (jobId) removePageSessionState(getPageSessionStorage(), wizardScope(jobId, actorId, role))
}

export function WorkbookImportWizard({ onDone }: { onDone?: () => void }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const actorId = useAuthStore((state) => state.user?.id ?? '')
  const role = useAuthStore((state) => state.user?.role ?? '')
  const resumedJobId = searchParams.get('job')
  const restoredState = useMemo(
    () => (resumedJobId && actorId && role ? readStoredWizardState(resumedJobId, actorId, role) : null),
    [actorId, resumedJobId, role],
  )
  const categoriesQuery = useCategories()
  const uploadMutation = useUploadInventoryWorkbookImport()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    restoredState?.step ?? (restoredState?.preview ? 3 : restoredState ? 2 : resumedJobId ? 4 : 1),
  )
  const [file, setFile] = useState<File | null>(null)
  const [uploadResult, setUploadResult] = useState<UploadInventoryWorkbookImportResult | null>(
    restoredState?.uploadResult ?? null,
  )
  const [sheetStates, setSheetStates] = useState<Record<number, SheetState>>(restoredState?.sheetStates ?? {})
  const [preview, setPreview] = useState<ImportPreviewSummary | null>(restoredState?.preview ?? null)
  const [skipInvalid, setSkipInvalid] = useState(false)
  const showActionError = (message: string) => {
    toast.error(message, { closeButton: true, duration: Infinity })
  }
  const [rowOffset, setRowOffset] = useState(restoredState?.rowOffset ?? 0)
  const [rowStatus, setRowStatus] = useState<ImportRowStatus | ''>(restoredState?.rowStatus ?? '')
  const [previewSheetIndex, setPreviewSheetIndex] = useState<number | null>(() => {
    if (restoredState?.previewSheetIndex !== undefined) return restoredState.previewSheetIndex
    const firstIncludedSheet = restoredState?.uploadResult.sheets.find((sheet) => restoredState.sheetStates[sheet.index]?.included)
    return firstIncludedSheet?.index ?? null
  })
  const [jobId, setJobId] = useState<string | null>(resumedJobId)
  const [extractedImages, setExtractedImages] = useState<PreparedImageUploadEntry[]>([])
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [imageUpload, setImageUpload] = useState<{
    total: number
    done: number
    uploaded: number
    reused: number
    failed: Array<{ fingerprint: string; code: string; message: string }>
  } | null>(null)
  const [prepareState, setPrepareState] = useState<{
    status: 'idle' | 'preparing' | 'prepared'
    originalBytes?: number
    uploadBytes?: number
    removedEntries?: number
    imageCount?: number
  }>({ status: 'idle' })

  const previewMutation = usePreviewInventoryWorkbookImport(jobId)
  const commitMutation = useCommitInventoryWorkbookImport(jobId)
  const retryMutation = useRetryInventoryWorkbookImport(jobId)
  const imagesMutation = useUploadInventoryImportImages()
  const errorsMutation = useDownloadInventoryImportErrors()
  const jobQuery = useInventoryImportJob(jobId, step === 4)
  const rowsQuery = useInventoryImportRows(
    jobId,
    {
      offset: rowOffset,
      limit: 25,
      ...(rowStatus ? { status: rowStatus } : {}),
      ...(step === 3 && previewSheetIndex !== null ? { sheetIndex: previewSheetIndex } : {}),
    },
    Boolean(jobId) && (step === 3 || step === 4),
  )
  const sourceRowsQuery = useInventoryImportSourceRows(
    jobId,
    { sheetIndex: previewSheetIndex ?? undefined, status: rowStatus || undefined, offset: rowOffset, limit: 25 },
    Boolean(jobId) && step === 3 && previewSheetIndex !== null,
  )

  const categories = categoriesQuery.data ?? []
  const sheets = useMemo(() => uploadResult?.sheets ?? [], [uploadResult])
  const previewImageFiles = useMemo(() => {
    const files: Record<string, File> = {}
    for (const image of extractedImages) {
      for (const assignment of image.assignments) {
        files[`${assignment.sheetIndex}:${assignment.rowIndex}`] = image.file
      }
    }
    return files
  }, [extractedImages])

  const includedCount = useMemo(
    () => sheets.filter((sheet) => sheetStates[sheet.index]?.included).length,
    [sheetStates, sheets],
  )

  useEffect(() => {
    if (!jobId || !actorId || !role || !uploadResult || (step !== 2 && step !== 3)) return
    writeStoredWizardState({ jobId, uploadResult, sheetStates, preview, step, rowOffset, rowStatus, previewSheetIndex }, actorId, role)
  }, [actorId, jobId, preview, previewSheetIndex, role, rowOffset, rowStatus, sheetStates, step, uploadResult])

  const updateSheetState = useCallback((sheetIndex: number, patch: Partial<SheetState>) => {
    setSheetStates((current) => ({
      ...current,
      [sheetIndex]: { ...current[sheetIndex], ...patch },
    }))
  }, [])

  const addVisibleField = useCallback((sheetIndex: number, field: ImportField) => {
    setSheetStates((current) => {
      const state = current[sheetIndex]
      if (!state || (state.visibleFields ?? CORE_FIELD_KEYS).includes(field)) return current
      return {
        ...current,
        [sheetIndex]: {
          ...state,
          visibleFields: [...(state.visibleFields ?? CORE_FIELD_KEYS), field],
          mappings: { ...state.mappings, [field]: state.mappings[field] ?? { mode: 'skip' } },
        },
      }
    })
  }, [])

  const updateMapping = useCallback(
    (sheetIndex: number, field: ImportField, next: MappingChoice) => {
      setSheetStates((current) => ({
        ...current,
        [sheetIndex]: {
          ...current[sheetIndex],
          mappings: { ...current[sheetIndex].mappings, [field]: next },
        },
      }))
    },
    [],
  )

  const handleFileSelection = (candidate: File | null) => {
    if (!candidate) {
      return
    }
    if (!candidate.name.toLowerCase().endsWith('.xlsx')) {
      showActionError('Choose an .xlsx workbook.')
      return
    }
    setFile(candidate)
    setPrepareState({ status: 'idle' })
  }

  const uploadImagesInBackground = useCallback(async (targetJobId: string, entries: PreparedImageUploadEntry[]) => {
    const nextState = {
      total: entries.length,
      done: 0,
      uploaded: 0,
      reused: 0,
      failed: [] as Array<{ fingerprint: string; code: string; message: string }>,
    }
    setImageUpload(entries.length > 0 ? { ...nextState } : null)

    const BATCH_SIZE = 10
    for (let offset = 0; offset < entries.length; offset += BATCH_SIZE) {
      const batch = entries.slice(offset, offset + BATCH_SIZE)
      try {
        const batchResult = await imagesMutation.mutateAsync({ jobId: targetJobId, entries: batch })
        nextState.uploaded += batchResult.uploaded
        nextState.reused += batchResult.reused
        nextState.failed.push(...batchResult.failed.map((failure) => ({
          fingerprint: failure.fingerprint,
          code: failure.error.code,
          message: failure.error.message,
        })))
      } catch (caught) {
        const message = getErrorMessage(caught, {
          context: 'create',
          fallback: 'Photo upload failed for this batch.',
        })
        nextState.failed.push(...batch.map((entry) => ({
          fingerprint: entry.fingerprint,
          code: 'IMAGE_BATCH_FAILED',
          message,
        })))
      }
      nextState.done += batch.length
      setImageUpload({ ...nextState })
    }
  }, [imagesMutation])

  const handleUpload = async () => {
    if (!file) {
      showActionError('Choose an .xlsx workbook first.')
      return
    }
    setPrepareState({ status: 'preparing' })
    try {
      const prepared = await prepareWorkbookUpload(file)
      setPrepareState({
        status: 'prepared',
        originalBytes: prepared.originalBytes,
        uploadBytes: prepared.uploadBytes,
        removedEntries: prepared.removedEntries,
        imageCount: prepared.images.length,
      })
      const result = await uploadMutation.mutateAsync(prepared.file)
      setExtractedImages(prepared.images)

      const embeddedBySheet = new Map<number, { columns: Set<number>; count: number }>()
      for (const image of prepared.images) {
        for (const assignment of image.assignments) {
          const entry = embeddedBySheet.get(assignment.sheetIndex) ?? { columns: new Set<number>(), count: 0 }
          entry.columns.add(assignment.columnIndex)
          entry.count += 1
          embeddedBySheet.set(assignment.sheetIndex, entry)
        }
      }

      const nextStates = Object.fromEntries(
        result.sheets.map((sheet) => {
          const embedded = embeddedBySheet.get(sheet.index)
          return [
            sheet.index,
            makeSheetState(
              sheet,
              categories,
              embedded ? { columns: [...embedded.columns].sort((a, b) => a - b), count: embedded.count } : undefined,
            ),
          ]
        }),
      ) as Record<number, SheetState>
      setUploadResult(result)
      setSheetStates(nextStates)
      setJobId(result.job.id)
      setSearchParams({ job: result.job.id })
      setPreview(null)
      writeStoredWizardState({ jobId: result.job.id, uploadResult: result, sheetStates: nextStates, preview: null, step: 2, rowOffset: 0, rowStatus: '', previewSheetIndex: null }, actorId, role)
      setRowOffset(0)
      setRowStatus('')
      setStep(2)
      // The job ID comes from the staged response. Passing it directly avoids
      // routing image requests through stale React state and lets mapping begin immediately.
      void uploadImagesInBackground(result.job.id, prepared.images)
    } catch (error) {
      setPrepareState({ status: 'idle' })
      setImageUpload(null)
      showActionError(getErrorMessage(error, { context: 'create', fallback: 'Unable to prepare the workbook.' }))
    }
  }

  const handlePreview = async () => {
    const { request, error } = buildPreviewRequest(sheets, sheetStates)
    if (!request) {
      showActionError(error ?? 'Check the mapping and try again.')
      return
    }
    setRowOffset(0)
    setRowStatus('')
    try {
      const result = await previewMutation.mutateAsync(request)
      setPreview(result)
      if (jobId && uploadResult) {
        writeStoredWizardState({ jobId, uploadResult, sheetStates, preview: result, step: 3, rowOffset, rowStatus, previewSheetIndex }, actorId, role)
      }
      setSkipInvalid(false)
      setPreviewSheetIndex(request.sheets[0]?.sheetIndex ?? null)
      setStep(3)
    } catch (caught) {
      showActionError(getErrorMessage(caught, { context: 'update', fallback: 'Unable to validate the workbook.' }))
    }
  }

  const handleRetryImages = async () => {
    if (!jobId) {
      return
    }
    const failedFingerprints = new Set(imageUpload?.failed.map((item) => item.fingerprint) ?? [])
    const entries = extractedImages.filter((entry) => failedFingerprints.has(entry.fingerprint))
    if (entries.length === 0) {
      return
    }
    try {
      let uploaded = 0
      const remainingFailures: Array<{ fingerprint: string; code: string; message: string }> = []
      const BATCH_SIZE = 10
      for (let offset = 0; offset < entries.length; offset += BATCH_SIZE) {
        const batch = entries.slice(offset, offset + BATCH_SIZE)
        const result = await imagesMutation.mutateAsync({ jobId, entries: batch })
        uploaded += result.uploaded + result.reused
        for (const failure of result.failed) {
          remainingFailures.push({ fingerprint: failure.fingerprint, code: failure.error.code, message: failure.error.message })
        }
      }
      setImageUpload((current) =>
        current
          ? {
              ...current,
              uploaded: current.uploaded + uploaded,
              failed: remainingFailures,
            }
          : current,
      )
      const stillFailing = new Set(remainingFailures.map((item) => item.fingerprint))
      setExtractedImages((current) =>
        current.filter((entry) => !failedFingerprints.has(entry.fingerprint) || stillFailing.has(entry.fingerprint)),
      )
      await jobQuery.refetch()
    } catch (caught) {
      showActionError(getErrorMessage(caught, { context: 'update', fallback: 'Unable to retry the failed images.' }))
    }
  }

  const handleCommit = async () => {
    if (!preview) {
      return
    }
    if (imageUpload && imageUpload.done < imageUpload.total) {
      showActionError('Wait for the current photo uploads to finish before starting the import.')
      return
    }
    try {
      const job = await commitMutation.mutateAsync({ revision: preview.job.revision, skipInvalid })
      setJobId(job.id)
      setStep(4)
      clearStoredWizardState(jobId, actorId, role)
    } catch (caught) {
      showActionError(getErrorMessage(caught, { context: 'create', fallback: 'Unable to start the import.' }))
    }
  }

  const handleRetry = async () => {
    try {
      await retryMutation.mutateAsync()
      clearStoredWizardState(jobId, actorId, role)
    } catch (caught) {
      showActionError(getErrorMessage(caught, { context: 'update', fallback: 'Unable to retry the import.' }))
    }
  }

  const reset = () => {
    setStep(1)
    setFile(null)
    setUploadResult(null)
    setSheetStates({})
    setPreview(null)
    setSkipInvalid(false)
    setRowOffset(0)
    setRowStatus('')
    setPreviewSheetIndex(null)
    setJobId(null)
    setExtractedImages([])
    setImageUpload(null)
    setPrepareState({ status: 'idle' })
    setSearchParams({})
    clearStoredWizardState(jobId, actorId, role)
  }

  const job = jobQuery.data
  const previewRows = useMemo(() => rowsQuery.data?.rows ?? preview?.rows ?? [], [rowsQuery.data?.rows, preview?.rows])
  const previewRowTotal = rowsQuery.data?.total ?? preview?.rows.length ?? 0
  const previewSheet = sheets.find((sheet) => sheet.index === previewSheetIndex)
  const sourcePreviewRows = sourceRowsQuery.data?.rows ?? []
  const previewRowsByKey = useMemo(
    () => new Map(previewRows.map((row) => [`${row.sheetIndex}:${row.rowIndex}`, row])),
    [previewRows],
  )
  const terminal = job ? ['COMPLETED', 'PARTIAL', 'FAILED'].includes(job.status) : false
  const imageUploadPercent =
    imageUpload && imageUpload.total > 0 ? Math.round((imageUpload.done / imageUpload.total) * 100) : 0
  const jobProgressPercent =
    job && job.totalRows > 0 ? Math.min(100, Math.round((job.processedRows / job.totalRows) * 100)) : 0

  return (
    <div className="space-y-6">
      <StepHeader step={step} />

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Upload an Excel workbook</CardTitle>
            <CardDescription>
              Import creates new products only. Existing SKUs are reported and skipped; nothing is updated.
              Large workbooks are prepared locally: embedded photos are extracted for upload while the workbook
              values are uploaded separately.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              <label
                htmlFor="workbook-import-file"
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDraggingFile(true)
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDraggingFile(false)
                  handleFileSelection(event.dataTransfer.files?.[0] ?? null)
                }}
                className={cn(
                  'group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-6 py-8 text-center transition-colors duration-fast hover:border-brand-600/60 hover:bg-surface focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2',
                  isDraggingFile && 'border-brand-600 bg-brand-50',
                  (uploadMutation.isPending || prepareState.status === 'preparing') && 'pointer-events-none opacity-60',
                )}
              >
                <span className="flex size-11 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <FileSpreadsheet className="size-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="max-w-full break-all text-sm font-medium text-text-primary group-hover:underline group-hover:underline-offset-4">
                  {file ? file.name : 'Choose an .xlsx workbook'}
                </span>
                <span className="text-xs text-text-secondary">
                  {file ? `${formatBytes(file.size)} selected — drop another file to replace it` : 'Click to browse or drag and drop'}
                </span>
                <input
                  id="workbook-import-file"
                  type="file"
                  accept=".xlsx"
                  aria-describedby="workbook-import-help"
                  className="sr-only"
                  disabled={uploadMutation.isPending || prepareState.status === 'preparing'}
                  onChange={(event) => handleFileSelection(event.target.files?.[0] ?? null)}
                />
              </label>
              {file ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary transition-colors duration-fast hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                  onClick={() => {
                    setFile(null)
                    setPrepareState({ status: 'idle' })
                  }}
                >
                  <X className="size-3.5" strokeWidth={2} /> Remove file
                </button>
              ) : null}
              <p id="workbook-import-help" className="text-xs leading-5 text-text-secondary">
                Up to 10 MB uploaded, 25 sheets, 10,000 rows. Embedded photos are extracted and attached
                automatically; formulas and error cells cannot be imported.
              </p>
              <div aria-live="polite" className="space-y-1 text-xs text-text-secondary">
                {prepareState.status === 'preparing' ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Preparing the workbook and
                    extracting embedded photos…
                  </span>
                ) : null}
                {prepareState.status === 'prepared' && prepareState.originalBytes !== undefined ? (
                  <span>
                    Prepared locally: {formatBytes(prepareState.originalBytes)} → {formatBytes(prepareState.uploadBytes ?? 0)}
                    {prepareState.removedEntries ? ` · ${prepareState.removedEntries} media entries stripped` : ''}
                    {prepareState.imageCount
                      ? ` · ${prepareState.imageCount} product photo${prepareState.imageCount === 1 ? '' : 's'} extracted`
                      : ''}
                    . Only values are uploaded.
                  </span>
                ) : null}
              </div>
            </div>
            <Button
              type="button"
              aria-busy={uploadMutation.isPending || prepareState.status === 'preparing'}
              onClick={() => void handleUpload()}
              disabled={uploadMutation.isPending || prepareState.status === 'preparing' || !file}
            >
              {uploadMutation.isPending || prepareState.status === 'preparing' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {uploadMutation.isPending
                ? 'Uploading values...'
                : prepareState.status === 'preparing'
                  ? 'Preparing workbook...'
                  : 'Upload and choose sheets'}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Choose sheets, header rows, and categories</CardTitle>
              <CardDescription>
                Each selected sheet becomes one category. An unknown sheet name is proposed as a new local category.
                Matching a category name is exact; adjust it explicitly.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {sheets.map((sheet) => {
                const state = sheetStates[sheet.index]
                if (!state) return null
                return (
                  <div key={sheet.index} className="rounded-lg border border-border p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Checkbox
                        id={`sheet-include-${sheet.index}`}
                        checked={state.included}
                        onCheckedChange={(checked) =>
                          updateSheetState(sheet.index, { included: checked === true })
                        }
                      />
                      <label htmlFor={`sheet-include-${sheet.index}`} className="font-medium text-text-primary">
                        {sheet.name}
                      </label>
                      {sheet.hidden ? <Badge variant="secondary">Hidden</Badge> : null}
                      <span className="text-xs text-text-secondary">{sheet.nonEmptyRowCount} non-empty rows</span>
                      {(state.embeddedPhotoCount ?? 0) > 0 ? (
                        <Badge variant="secondary">
                          {state.embeddedPhotoCount} embedded photo{(state.embeddedPhotoCount ?? 0) === 1 ? '' : 's'}
                        </Badge>
                      ) : null}
                    </div>
                    {(state.embeddedPhotoCount ?? 0) > 0 ? (
                      <p className="mt-2 rounded-lg border border-border bg-surface p-2 text-xs text-text-secondary">
                        This sheet contains {state.embeddedPhotoCount} embedded picture
                        {(state.embeddedPhotoCount ?? 0) === 1 ? '' : 's'}. They are attached to the imported rows
                        automatically, so the Photo column stays <strong>Do not import</strong> (it contains pictures,
                        not URLs).
                      </p>
                    ) : null}

                    {state.included ? (
                      <div className="mt-4 grid gap-4 md:grid-cols-3">
                        <div>
                          <label htmlFor={`header-row-${sheet.index}`} className="mb-1 block text-xs font-medium text-text-primary">
                            Header row
                          </label>
                          <Input
                            id={`header-row-${sheet.index}`}
                            type="number"
                            min={1}
                            value={state.headerRowIndex}
                            onChange={(event) =>
                              updateSheetState(sheet.index, { headerRowIndex: Number(event.target.value) })
                            }
                          />
                        </div>
                        <div>
                          <label htmlFor={`category-mode-${sheet.index}`} className="mb-1 block text-xs font-medium text-text-primary">
                            Destination category
                          </label>
                          <select
                            id={`category-mode-${sheet.index}`}
                            className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                            value={state.categoryMode}
                            onChange={(event) =>
                              updateSheetState(sheet.index, {
                                categoryMode: event.target.value as 'existing' | 'new',
                              })
                            }
                          >
                            <option value="new">Create category “{sheet.name}”</option>
                            <option value="existing">Use an existing category</option>
                          </select>
                        </div>
                        <div>
                          {state.categoryMode === 'existing' ? (
                            <>
                              <label htmlFor={`category-${sheet.index}`} className="mb-1 block text-xs font-medium text-text-primary">
                                Existing category
                              </label>
                              <select
                                id={`category-${sheet.index}`}
                                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                                value={state.categoryId}
                                onChange={(event) =>
                                  updateSheetState(sheet.index, { categoryId: event.target.value })
                                }
                              >
                                <option value="">Choose a category</option>
                                {categories.map((category) => (
                                  <option key={category.id} value={category.id}>
                                    {category.name}
                                  </option>
                                ))}
                              </select>
                            </>
                          ) : (
                            <>
                              <label htmlFor={`new-category-${sheet.index}`} className="mb-1 block text-xs font-medium text-text-primary">
                                New category name
                              </label>
                              <Input
                                id={`new-category-${sheet.index}`}
                                value={state.newCategoryName}
                                maxLength={191}
                                onChange={(event) =>
                                  updateSheetState(sheet.index, { newCategoryName: event.target.value })
                                }
                              />
                            </>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })}
              <p className="text-sm text-text-secondary">
                {includedCount} of {sheets.length} sheet{sheets.length === 1 ? '' : 's'} selected.
              </p>
              {imageUpload && imageUpload.total > 0 ? (
                <div
                  aria-live="polite"
                  className="rounded-lg border border-border bg-surface p-3 text-sm text-text-secondary"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                      <ImageIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2 font-medium text-text-primary">
                        Product photos
                        <span className="text-xs font-normal tabular-nums text-text-secondary">
                          {imageUpload.done}/{imageUpload.total} processed
                        </span>
                      </p>
                      <p className="mt-1 text-xs tabular-nums">
                        {imageUpload.uploaded} uploaded
                        {imageUpload.reused ? ` · ${imageUpload.reused} reused from an earlier import` : ''}
                        {imageUpload.failed.length ? ` · ${imageUpload.failed.length} failed` : ''}
                      </p>
                      <div
                        role="progressbar"
                        aria-label="Photo upload progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={imageUploadPercent}
                        className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
                      >
                        <div
                          className={cn(
                            'h-full rounded-full transition-[width] duration-normal motion-reduce:transition-none',
                            imageUpload.failed.length > 0 ? 'bg-rejected-text' : 'bg-brand-600',
                          )}
                          style={{ width: `${imageUploadPercent}%` }}
                        />
                      </div>
                      {imageUpload.done < imageUpload.total ? (
                        <p className="mt-2 flex items-center gap-2 text-xs">
                          <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Uploading photos to
                          WordPress…
                        </p>
                      ) : null}
                      {imageUpload.failed.length > 0 && imageUpload.done >= imageUpload.total ? (
                        <p className="mt-2 flex items-start gap-2 text-xs text-rejected-text">
                          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {imageUpload.failed.length} photo{imageUpload.failed.length === 1 ? '' : 's'} could not
                            be uploaded. Check the reason below after the import and retry when WordPress is available.
                          </span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Map columns</CardTitle>
              <CardDescription>
                Map each product field to an Excel column or an explicit constant. SKU and Name must be mapped.
                Price and Total Qty must be mapped or given a default. Embedded photos are attached by row
                automatically; their column is labelled <strong>embedded photos</strong> and Image URL should stay
                <strong> Do not import</strong>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {sheets.filter((sheet) => sheetStates[sheet.index]?.included).map((sheet) => {
                const state = sheetStates[sheet.index]
                return (
                  <section key={sheet.index} className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileSpreadsheet className="size-4 text-text-secondary" />
                      <h3 className="font-medium text-text-primary">{sheet.name}</h3>
                      <Badge variant="secondary">{sheet.nonEmptyRowCount} rows</Badge>
                    </div>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <p className="max-w-2xl text-xs leading-5 text-text-secondary">
                        Core fields are shown first. Add any safe Product field already in Verde to map it from this sheet.
                      </p>
                      <label className="grid gap-1 text-xs font-medium text-text-primary">
                        Add product field
                        <select
                          className="h-9 min-w-52 rounded-lg border border-border bg-background px-2 text-sm font-normal text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                          value=""
                          onChange={(event) => {
                            const field = event.target.value as ImportField
                            if (field) addVisibleField(sheet.index, field)
                          }}
                        >
                          <option value="">Select a field…</option>
                          {FIELDS.filter((definition) => !(state.visibleFields ?? CORE_FIELD_KEYS).includes(definition.key)).map((definition) => (
                            <option key={definition.key} value={definition.key}>{definition.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <MappingTable
                      sheet={sheet}
                      state={state}
                      onMappingChange={(field, next) => updateMapping(sheet.index, field, next)}
                    />
                    <div className="grid gap-3 rounded-lg border border-border p-3 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`price-format-${sheet.index}`}
                          className="mb-1 block text-xs font-medium text-text-primary"
                        >
                          Price format
                        </label>
                        <select
                          id={`price-format-${sheet.index}`}
                          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                          value={state.priceFormat ?? 'plain'}
                          onChange={(event) =>
                            updateSheetState(sheet.index, {
                              priceFormat: event.target.value as 'plain' | 'currency',
                            })
                          }
                        >
                          <option value="plain">Plain number (700 or 700.50)</option>
                          <option value="currency">Strip currency (QR 700, $1,234.50)</option>
                        </select>
                        <p className="mt-1 text-xs text-text-secondary">
                          Currency mode removes letters, symbols, and thousands commas before validating the price.
                        </p>
                      </div>
                      <div>
                        <label
                          htmlFor={`name-fallback-${sheet.index}`}
                          className="mb-1 block text-xs font-medium text-text-primary"
                        >
                          Name fallback if blank
                        </label>
                        <select
                          id={`name-fallback-${sheet.index}`}
                          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                          value={state.nameFallbackColumnIndex || 0}
                          onChange={(event) =>
                            updateSheetState(sheet.index, {
                              nameFallbackColumnIndex: Number(event.target.value),
                            })
                          }
                        >
                          <option value={0}>None</option>
                          {sheet.columns.map((column) => (
                            <option key={column.index} value={column.index}>
                              {column.letter}
                              {column.header ? ` · ${column.header}` : ''}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-xs text-text-secondary">
                          Used only when the mapped Name cell is blank or invalid. The primary Name still wins.
                        </p>
                      </div>
                    </div>
                    <details className="text-sm">
                      <summary className="cursor-pointer rounded text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2">
                        Preview first rows
                      </summary>
                      <div className="mt-2">
                        <SampleTable sheet={sheet} />
                      </div>
                    </details>
                  </section>
                )
              })}
            </CardContent>
          </Card>

          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button
              type="button"
              aria-busy={previewMutation.isPending}
              onClick={() => void handlePreview()}
              disabled={previewMutation.isPending || includedCount === 0}
            >
              {previewMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
              {previewMutation.isPending ? 'Validating...' : 'Validate and preview'}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 && preview ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Review the import</CardTitle>
              <CardDescription>
                Nothing has been created yet. Confirm to create the valid products shown below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile
                  label="Create"
                  value={preview.summary.create}
                  icon={<CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden="true" />}
                  iconClassName="bg-approved-bg text-approved-text"
                  valueClassName="text-approved-text"
                />
                <StatTile
                  label="Skip duplicate SKUs"
                  value={preview.summary.duplicate}
                  icon={<Copy className="size-4" strokeWidth={1.75} aria-hidden="true" />}
                  iconClassName="border border-border bg-surface-raised text-text-secondary"
                />
                <StatTile
                  label="Invalid"
                  value={preview.summary.invalid}
                  icon={<AlertCircle className="size-4" strokeWidth={1.75} aria-hidden="true" />}
                  iconClassName="bg-rejected-bg text-rejected-text"
                  valueClassName="text-rejected-text"
                />
                <StatTile
                  label="Ignored"
                  value={preview.summary.skipped}
                  icon={<SkipForward className="size-4" strokeWidth={1.75} aria-hidden="true" />}
                  iconClassName="border border-border bg-surface-raised text-text-secondary"
                  valueClassName="text-text-secondary"
                />
              </div>

              <p className="text-sm text-text-secondary">
                WordPress product sync is <strong>{preview.syncEnabled ? 'enabled' : 'disabled'}</strong> for this
                import. Categories are created locally only; no remote category is created.
              </p>

              {preview.images && preview.images.total > 0 ? (
                <p className="text-sm text-text-secondary">
                  Product photos: <strong>{preview.images.uploaded}</strong> ready on rows
                  {preview.images.failed > 0 ? (
                    <>
                      {' '}· <strong className="text-rejected-text">{preview.images.failed} failed to upload</strong> (those products
                      will be created without a photo; retry after the import)
                    </>
                  ) : null}
                  .
                </p>
              ) : null}

              {preview.summary.invalid > 0 ? (
                <label htmlFor="skip-invalid-rows" className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm text-text-primary">
                  <Checkbox id="skip-invalid-rows" checked={skipInvalid} onCheckedChange={(checked) => setSkipInvalid(checked === true)} />
                  <span>
                    Skip {preview.summary.invalid} invalid row{preview.summary.invalid === 1 ? '' : 's'} and import the
                    rest. Invalid rows are excluded from creation.
                  </span>
                </label>
              ) : null}

              <div className="space-y-3">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {sheets.filter((sheet) => sheetStates[sheet.index]?.included).map((sheet) => (
                    <button
                      key={sheet.index}
                      type="button"
                      aria-pressed={sheet.index === previewSheetIndex}
                      className={cn(
                        'shrink-0 rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600',
                        sheet.index === previewSheetIndex ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-border bg-background text-text-secondary hover:text-text-primary',
                      )}
                      onClick={() => {
                        setPreviewSheetIndex(sheet.index)
                        setRowOffset(0)
                        setRowStatus('')
                      }}
                    >
                      {sheet.name}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-text-secondary">
                  Source columns are shown as uploaded. Photos use their original row and column placement; image URLs are not substituted for embedded photos.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="h-9 rounded-lg border border-border bg-background px-2 text-sm shadow-sm transition-colors duration-fast focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
                  value={rowStatus}
                  onChange={(event) => {
                    setRowStatus(event.target.value as ImportRowStatus | '')
                    setRowOffset(0)
                  }}
                  aria-label="Filter preview rows by status"
                >
                  <option value="">All statuses</option>
                  {['CREATE', 'DUPLICATE', 'INVALID', 'SKIPPED'].map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
                <span className="text-sm text-text-secondary">{previewRowTotal} row(s)</span>
              </div>

              <div aria-live="polite" className="space-y-2 text-sm">
                {sourceRowsQuery.isPending ? (
                  <p className="flex items-center gap-2 text-text-secondary"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading source rows…</p>
                ) : null}
                {sourceRowsQuery.isError ? (
                  <div role="alert" className="flex flex-wrap items-center gap-2 text-rejected-text">
                    <span>Could not load source rows.</span>
                    <Button type="button" variant="secondary" onClick={() => void sourceRowsQuery.refetch()}>Retry</Button>
                  </div>
                ) : null}
                {!sourceRowsQuery.isPending && !sourceRowsQuery.isError && sourcePreviewRows.length === 0 ? (
                  <p className="text-text-secondary">No source rows match this filter.</p>
                ) : null}
              </div>

              <div className="space-y-2 sm:hidden">
                {sourcePreviewRows.map((sourceRow) => {
                  const row = previewRowsByKey.get(`${sourceRow.sheetIndex}:${sourceRow.rowIndex}`)
                  const photoFile = previewImageFiles[`${sourceRow.sheetIndex}:${sourceRow.rowIndex}`]
                  const remotePhotoUrl = sourceRow.image?.imageUrl
                  const notes = row?.errors.length
                    ? row.errors.map((error) => `${error.field ? `${error.field}: ` : ''}${error.message}`).join('; ')
                    : '—'
                  return (
                    <article key={`${sourceRow.sheetIndex}-${sourceRow.rowIndex}`} className="rounded-lg border border-border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                        <span className="font-mono text-text-secondary">Row {sourceRow.rowIndex}</span>
                        {row ? <StatusBadge status={row.status} /> : <span className="text-text-secondary">Loading status…</span>}
                      </div>
                      <p className="py-2 text-xs text-rejected-text"><span className="font-medium">Import notes: </span>{notes}</p>
                      <dl className="space-y-2 border-t border-border pt-2">
                        {(previewSheet?.columns ?? []).map((column) => {
                          const cell = sourceRow.cells.find((candidate) => candidate.column === column.index)
                          const isPhoto = Boolean((photoFile || remotePhotoUrl) && sheetStates[sourceRow.sheetIndex]?.embeddedPhotoColumns?.includes(column.index))
                          return (
                            <div key={column.index} className="grid grid-cols-[minmax(5rem,1fr)_2fr] gap-2">
                              <dt className="text-xs font-medium text-text-secondary">{column.letter}{column.header ? ` · ${column.header}` : ''}</dt>
                              <dd className="min-w-0 break-words text-text-primary">
                                {isPhoto ? <EmbeddedPreviewImage file={photoFile} remoteUrl={remotePhotoUrl} rowIndex={sourceRow.rowIndex} /> : cell && cell.type !== 'empty' ? String(cell.value ?? cell.error ?? '') : '—'}
                              </dd>
                            </div>
                          )
                        })}
                      </dl>
                    </article>
                  )
                })}
              </div>

              <div className="hidden overflow-x-auto rounded-lg border border-border sm:block" role="region" aria-label={`${previewSheet?.name ?? 'Workbook'} sheet preview`} tabIndex={0}>
                <table className="w-full min-w-max text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-text-secondary">
                    <tr>
                      <th scope="col" className="sticky left-0 z-10 bg-surface px-3 py-2">Row</th>
                      <th scope="col" className="px-3 py-2">Status</th>
                      {(previewSheet?.columns ?? []).map((column) => (
                        <th key={column.index} scope="col" className="min-w-36 px-3 py-2">
                          {column.letter}{column.header ? ` · ${column.header}` : ''}
                        </th>
                      ))}
                      <th scope="col" className="min-w-56 px-3 py-2">Import notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sourcePreviewRows.map((sourceRow) => {
                      const row = previewRowsByKey.get(`${sourceRow.sheetIndex}:${sourceRow.rowIndex}`)
                      const photoFile = previewImageFiles[`${sourceRow.sheetIndex}:${sourceRow.rowIndex}`]
                      const remotePhotoUrl = sourceRow.image?.imageUrl
                      return (
                        <tr key={`${sourceRow.sheetIndex}-${sourceRow.rowIndex}`} className="border-t border-border align-top">
                          <td className="sticky left-0 bg-background px-3 py-2 font-mono text-text-secondary">{sourceRow.rowIndex}</td>
                          <td className="px-3 py-2">{row ? <StatusBadge status={row.status} /> : <span className="text-text-secondary">Loading…</span>}</td>
                          {(previewSheet?.columns ?? []).map((column) => {
                            const cell = sourceRow.cells.find((candidate) => candidate.column === column.index)
                            const isPhoto = Boolean((photoFile || remotePhotoUrl) && sheetStates[sourceRow.sheetIndex]?.embeddedPhotoColumns?.includes(column.index))
                            return (
                              <td key={column.index} className="max-w-72 px-3 py-2 text-text-primary">
                                {isPhoto ? <EmbeddedPreviewImage file={photoFile} remoteUrl={remotePhotoUrl} rowIndex={sourceRow.rowIndex} /> : cell && cell.type !== 'empty' ? String(cell.value ?? cell.error ?? '') : '—'}
                              </td>
                            )
                          })}
                          <td className="px-3 py-2 text-xs text-rejected-text">
                            {row?.errors.length ? row.errors.map((error) => `${error.field ? `${error.field}: ` : ''}${error.message}`).join('; ') : '—'}
                          </td>
                        </tr>
                      )
                    })}
                    {!sourceRowsQuery.isPending && !sourceRowsQuery.isError && sourcePreviewRows.length === 0 ? (
                      <tr><td colSpan={(previewSheet?.columns.length ?? 0) + 3} className="px-3 py-4 text-center text-sm text-text-secondary">No source rows match this filter.</td></tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={rowOffset === 0}
                    onClick={() => setRowOffset((offset) => Math.max(0, offset - 25))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={rowOffset + 25 >= previewRowTotal}
                    onClick={() => setRowOffset((offset) => offset + 25)}
                  >
                    Next
                  </Button>
                </div>
                <Button
                  type="button"
                  aria-busy={commitMutation.isPending}
                  onClick={() => void handleCommit()}
                  disabled={commitMutation.isPending || preview.summary.create === 0 || (imageUpload !== null && imageUpload.done < imageUpload.total)}
                >
                  {commitMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                  {commitMutation.isPending ? 'Starting...' : `Create ${preview.summary.create} product${preview.summary.create === 1 ? '' : 's'}`}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Button type="button" variant="secondary" onClick={() => setStep(2)}>
            <ArrowLeft className="size-4" /> Back to mapping
          </Button>
        </div>
      ) : null}

      {step === 4 ? (
        <Card>
          <CardHeader>
            <CardTitle>Import results</CardTitle>
            <CardDescription>
              Local products are created first. WordPress sync status is reported separately and never rolls back a
              local product.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              aria-live="polite"
              className={cn(
                'rounded-xl border p-4',
                job?.status === 'COMPLETED' && 'border-approved-text/30 bg-approved-bg',
                job && ['PARTIAL', 'FAILED'].includes(job.status) && 'border-rejected-text/30 bg-rejected-bg',
                !job || !['COMPLETED', 'PARTIAL', 'FAILED'].includes(job.status) && 'border-border bg-background',
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    job?.status === 'COMPLETED' && 'bg-approved-text/10 text-approved-text',
                    job && ['PARTIAL', 'FAILED'].includes(job.status) && 'bg-rejected-text/10 text-rejected-text',
                    (!job || !['COMPLETED', 'PARTIAL', 'FAILED'].includes(job.status)) && 'border border-border bg-surface-raised text-text-secondary',
                  )}
                  aria-hidden="true"
                >
                  {job?.status === 'COMPLETED' ? (
                    <CheckCircle2 className="size-4.5" strokeWidth={1.75} />
                  ) : job && ['PARTIAL', 'FAILED'].includes(job.status) ? (
                    <AlertCircle className="size-4.5" strokeWidth={1.75} />
                  ) : job?.status === 'PROCESSING' ? (
                    <Loader2 className="size-4.5 animate-spin" />
                  ) : (
                    <Clock className="size-4.5" strokeWidth={1.75} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">Import status</p>
                  <p className="mt-0.5 text-xl font-semibold tabular-nums text-text-primary">
                    {jobQuery.isLoading ? 'Loading…' : job ? (JOB_STATUS_LABELS[job.status] ?? job.status) : 'Unknown'}
                  </p>
                  {job?.status === 'PROCESSING' ? (
                    <div className="mt-3">
                      <div
                        role="progressbar"
                        aria-label="Import progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={jobProgressPercent}
                        className="h-1.5 overflow-hidden rounded-full bg-border"
                      >
                        <div
                          className="h-full rounded-full bg-brand-600 transition-[width] duration-normal motion-reduce:transition-none"
                          style={{ width: `${jobProgressPercent}%` }}
                        />
                      </div>
                      <p className="mt-2 flex items-center gap-2 text-xs text-text-secondary">
                        <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Importing rows…
                        <span className="tabular-nums">
                          {job.processedRows}/{job.totalRows}
                        </span>
                      </p>
                    </div>
                  ) : null}
                  {job ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      {[
                        { label: 'Created', value: job.rowCounts.created },
                        { label: 'Duplicates', value: job.rowCounts.duplicate },
                        { label: 'Invalid', value: job.rowCounts.invalid },
                        { label: 'Failed', value: job.rowCounts.failed },
                      ].map((item) => (
                        <span key={item.label} className="rounded-md bg-background/60 px-2 py-1.5">
                          <span className="text-text-secondary">{item.label}: </span>
                          <strong className="tabular-nums text-text-primary">{item.value}</strong>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {job && job.errorCount > 0 ? (
              <Button
                type="button"
                variant="secondary"
                aria-busy={errorsMutation.isPending}
                onClick={() => void errorsMutation.mutateAsync(job.id)}
                disabled={errorsMutation.isPending}
              >
                <Download className="size-4" /> Download error report
              </Button>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {job && (job.status === 'PARTIAL' || job.status === 'FAILED') ? (
                <Button
                  type="button"
                  aria-busy={retryMutation.isPending}
                  onClick={() => void handleRetry()}
                  disabled={retryMutation.isPending}
                >
                  {retryMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                  Retry failed rows
                </Button>
              ) : null}
              {terminal && imageUpload && imageUpload.failed.length > 0 ? (
                <Button
                  type="button"
                  aria-busy={imagesMutation.isPending}
                  onClick={() => void handleRetryImages()}
                  disabled={imagesMutation.isPending}
                >
                  {imagesMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                  Retry {imageUpload.failed.length} failed photo{imageUpload.failed.length === 1 ? '' : 's'}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                disabled={!terminal}
                onClick={() => {
                  onDone?.()
                  navigate('/admin/inventory-grid')
                }}
              >
                <ArrowLeft className="size-4" /> Back to inventory grid
              </Button>
              <Button type="button" variant="secondary" onClick={reset} disabled={!terminal && job?.status !== 'READY' && job?.status !== 'STAGED'}>
                Start another import
              </Button>
            </div>

            {job?.status === 'READY' || job?.status === 'STAGED' ? (
              <p className="text-sm text-text-secondary">
                This import was previewed but not started. Start another import to upload the workbook again.
              </p>
            ) : null}

            {terminal ? (
              <p className="text-sm text-text-secondary">
                {job?.status === 'COMPLETED'
                  ? 'Import completed. The new categories and products are available in the inventory grid.'
                  : 'The import finished with rows that need attention. Retry only the failed rows; successful rows are kept.'}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
