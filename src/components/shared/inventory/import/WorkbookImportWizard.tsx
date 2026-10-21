import { useCallback, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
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
  usePreviewInventoryWorkbookImport,
  useRetryInventoryWorkbookImport,
  useUploadInventoryWorkbookImport,
} from '@/hooks/useInventoryWorkbookImport'
import { getErrorMessage } from '@/lib/errors'
import { prepareWorkbookUpload } from '@/lib/inventoryGrid/import/prepareWorkbookUpload'
import { cn } from '@/lib/utils'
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
  priceFormat: 'plain' | 'currency'
  nameFallbackColumnIndex: number
}

interface FieldDefinition {
  key: ImportField
  label: string
  required: boolean
  constantAllowed: boolean
  constantType: 'text' | 'number' | 'integer' | 'boolean'
}

const FIELDS: FieldDefinition[] = [
  { key: 'sku', label: 'SKU', required: true, constantAllowed: false, constantType: 'text' },
  { key: 'name', label: 'Name', required: true, constantAllowed: false, constantType: 'text' },
  { key: 'latinName', label: 'Latin Name', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'potSize', label: 'Pot Size', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'height', label: 'Height', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'price', label: 'Price', required: true, constantAllowed: true, constantType: 'number' },
  { key: 'totalQuantity', label: 'Total Qty', required: true, constantAllowed: true, constantType: 'integer' },
  { key: 'imageUrl', label: 'Image URL', required: false, constantAllowed: true, constantType: 'text' },
  { key: 'published', label: 'Published', required: false, constantAllowed: true, constantType: 'boolean' },
]

const HEADER_ALIASES: Record<ImportField, string[]> = {
  sku: ['sku'],
  name: ['name'],
  latinName: ['latin name'],
  potSize: ['pot size'],
  height: ['height'],
  price: ['price'],
  totalQuantity: ['total qty', 'total quantity'],
  imageUrl: ['image'],
  published: ['published'],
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

const makeDefaultMappings = (sheet: UploadedSheet): Record<ImportField, MappingChoice> => {
  const mappings = {} as Record<ImportField, MappingChoice>

  for (const definition of FIELDS) {
    const aliases = HEADER_ALIASES[definition.key]
    const column = sheet.columns.find((candidate) => aliases.includes(normalizeHeader(candidate.header)))
    mappings[definition.key] = column ? { mode: 'column', columnIndex: column.index } : { mode: 'skip' }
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
): SheetState => {
  const exactCategory = categories.find((category) => category.name.trim().toLowerCase() === sheet.name.trim().toLowerCase())
  const mappings = makeDefaultMappings(sheet)

  return {
    included: !sheet.hidden && sheet.nonEmptyRowCount > 0,
    headerRowIndex: 1,
    categoryMode: exactCategory ? 'existing' : 'new',
    categoryId: exactCategory?.id ?? '',
    newCategoryName: sheet.name,
    mappings,
    priceFormat: detectPriceFormat(sheet, mappings),
    nameFallbackColumnIndex: detectNameFallback(sheet, mappings),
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

  if (definition.constantType === 'number' || definition.constantType === 'integer') {
    const pattern = definition.constantType === 'integer' ? /^\d+$/ : /^\d+(\.\d{1,2})?$/
    if (!pattern.test(value)) {
      return {
        ok: false,
        message:
          definition.constantType === 'integer'
            ? 'Enter a non-negative whole number.'
            : 'Enter a non-negative amount with at most 2 decimals.',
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
  <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', statusTone(status))}>{status}</span>
)

const StepHeader = ({ step }: { step: 1 | 2 | 3 | 4 }) => {
  const labels = ['Upload', 'Map columns', 'Preview', 'Import']
  return (
    <ol className="flex flex-wrap gap-2 text-sm" aria-label="Import steps">
      {labels.map((label, index) => {
        const value = (index + 1) as 1 | 2 | 3 | 4
        return (
          <li
            key={label}
            className={cn(
              'rounded-full border px-3 py-1',
              value === step
                ? 'border-brand-600 bg-brand-100 text-brand-700'
                : value < step
                  ? 'border-border bg-surface text-text-primary'
                  : 'border-border text-text-secondary',
            )}
            aria-current={value === step ? 'step' : undefined}
          >
            {value}. {label}
          </li>
        )
      })}
    </ol>
  )
}

const MappingRow = ({
  definition,
  sheet,
  choice,
  onChange,
}: {
  definition: FieldDefinition
  sheet: UploadedSheet
  choice: MappingChoice
  onChange: (next: MappingChoice) => void
}) => {
  const selectValue =
    choice.mode === 'column' ? `column:${choice.columnIndex}` : choice.mode === 'constant' ? 'constant' : 'skip'
  const sampleRow = sheet.sampleRows[0]
  const sample = choice.mode === 'column' ? sampleRow?.cells.find((cell) => cell.column === choice.columnIndex) : undefined

  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className="px-3 py-2 text-left font-medium text-text-primary">
        {definition.label}
        {definition.required ? <span className="ml-1 text-error" aria-hidden="true">*</span> : null}
      </th>
      <td className="px-3 py-2">
        <select
          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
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
            </option>
          ))}
          {definition.constantAllowed ? <option value="constant">Constant / default</option> : null}
        </select>
        {sample && sample.type !== 'empty' ? (
          <p className="mt-1 text-xs text-text-secondary">
            Sample: {String(sample.value ?? sample.error ?? '')}
          </p>
        ) : null}
      </td>
      <td className="px-3 py-2">
        {choice.mode === 'constant' ? (
          definition.constantType === 'boolean' ? (
            <select
              className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
              value={choice.value}
              onChange={(event) => onChange({ mode: 'constant', value: event.target.value })}
              aria-label={`${sheet.name} ${definition.label} constant value`}
            >
              <option value="false">false</option>
              <option value="true">true</option>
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
        {FIELDS.map((definition) => (
          <MappingRow
            key={definition.key}
            definition={definition}
            sheet={sheet}
            choice={state.mappings[definition.key]}
            onChange={(next) => onMappingChange(definition.key, next)}
          />
        ))}
      </tbody>
    </table>
  </div>
)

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

const WIZARD_STORAGE_KEY = 'verde-workbook-import-wizard'

interface StoredWizardState {
  jobId: string
  uploadResult: UploadInventoryWorkbookImportResult
  sheetStates: Record<number, SheetState>
  preview: ImportPreviewSummary | null
}

const readStoredWizardState = (jobId: string): StoredWizardState | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(WIZARD_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredWizardState
    return parsed.jobId === jobId ? parsed : null
  } catch {
    return null
  }
}

const writeStoredWizardState = (state: StoredWizardState): void => {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(WIZARD_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage can be unavailable (private mode/quota); server state remains authoritative.
  }
}

const clearStoredWizardState = (): void => {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(WIZARD_STORAGE_KEY)
  } catch {
    // Ignore storage cleanup failures.
  }
}

export function WorkbookImportWizard({ onDone }: { onDone?: () => void }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const resumedJobId = searchParams.get('job')
  const restoredState = useMemo(
    () => (resumedJobId ? readStoredWizardState(resumedJobId) : null),
    [resumedJobId],
  )
  const categoriesQuery = useCategories()
  const uploadMutation = useUploadInventoryWorkbookImport()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    restoredState?.preview ? 3 : restoredState ? 2 : resumedJobId ? 4 : 1,
  )
  const [file, setFile] = useState<File | null>(null)
  const [uploadResult, setUploadResult] = useState<UploadInventoryWorkbookImportResult | null>(
    restoredState?.uploadResult ?? null,
  )
  const [sheetStates, setSheetStates] = useState<Record<number, SheetState>>(restoredState?.sheetStates ?? {})
  const [preview, setPreview] = useState<ImportPreviewSummary | null>(restoredState?.preview ?? null)
  const [skipInvalid, setSkipInvalid] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [rowOffset, setRowOffset] = useState(0)
  const [rowStatus, setRowStatus] = useState<ImportRowStatus | ''>('')
  const [jobId, setJobId] = useState<string | null>(resumedJobId)
  const [prepareState, setPrepareState] = useState<{
    status: 'idle' | 'preparing' | 'prepared'
    originalBytes?: number
    uploadBytes?: number
    removedEntries?: number
  }>({ status: 'idle' })

  const previewMutation = usePreviewInventoryWorkbookImport(jobId)
  const commitMutation = useCommitInventoryWorkbookImport(jobId)
  const retryMutation = useRetryInventoryWorkbookImport(jobId)
  const errorsMutation = useDownloadInventoryImportErrors()
  const jobQuery = useInventoryImportJob(jobId, step === 4)
  const rowsQuery = useInventoryImportRows(
    jobId,
    { offset: rowOffset, limit: 25, ...(rowStatus ? { status: rowStatus } : {}) },
    Boolean(jobId) && (step === 3 || step === 4),
  )

  const categories = categoriesQuery.data ?? []
  const sheets = useMemo(() => uploadResult?.sheets ?? [], [uploadResult])

  const includedCount = useMemo(
    () => sheets.filter((sheet) => sheetStates[sheet.index]?.included).length,
    [sheetStates, sheets],
  )

  const updateSheetState = useCallback((sheetIndex: number, patch: Partial<SheetState>) => {
    setSheetStates((current) => ({
      ...current,
      [sheetIndex]: { ...current[sheetIndex], ...patch },
    }))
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

  const handleUpload = async () => {
    if (!file) {
      setActionError('Choose an .xlsx workbook first.')
      return
    }
    setActionError(null)
    setPrepareState({ status: 'preparing' })
    try {
      const prepared = await prepareWorkbookUpload(file)
      setPrepareState({
        status: 'prepared',
        originalBytes: prepared.originalBytes,
        uploadBytes: prepared.uploadBytes,
        removedEntries: prepared.removedEntries,
      })
      const result = await uploadMutation.mutateAsync(prepared.file)
      const nextStates = Object.fromEntries(
        result.sheets.map((sheet) => [sheet.index, makeSheetState(sheet, categories)]),
      ) as Record<number, SheetState>
      setUploadResult(result)
      setSheetStates(nextStates)
      setJobId(result.job.id)
      setSearchParams({ job: result.job.id })
      setPreview(null)
      writeStoredWizardState({ jobId: result.job.id, uploadResult: result, sheetStates: nextStates, preview: null })
      setRowOffset(0)
      setRowStatus('')
      setStep(2)
    } catch (error) {
      setPrepareState({ status: 'idle' })
      setActionError(getErrorMessage(error, { context: 'create', fallback: 'Unable to prepare the workbook.' }))
    }
  }

  const handlePreview = async () => {
    const { request, error } = buildPreviewRequest(sheets, sheetStates)
    if (!request) {
      setActionError(error ?? 'Check the mapping and try again.')
      return
    }
    setActionError(null)
    setRowOffset(0)
    setRowStatus('')
    try {
      const result = await previewMutation.mutateAsync(request)
      setPreview(result)
      if (jobId && uploadResult) {
        writeStoredWizardState({ jobId, uploadResult, sheetStates, preview: result })
      }
      setSkipInvalid(false)
      setStep(3)
    } catch (caught) {
      setActionError(getErrorMessage(caught, { context: 'update', fallback: 'Unable to validate the workbook.' }))
    }
  }

  const handleCommit = async () => {
    if (!preview) {
      return
    }
    setActionError(null)
    try {
      const job = await commitMutation.mutateAsync({ revision: preview.job.revision, skipInvalid })
      setJobId(job.id)
      setStep(4)
      clearStoredWizardState()
    } catch (caught) {
      setActionError(getErrorMessage(caught, { context: 'create', fallback: 'Unable to start the import.' }))
    }
  }

  const handleRetry = async () => {
    setActionError(null)
    try {
      await retryMutation.mutateAsync()
      clearStoredWizardState()
    } catch (caught) {
      setActionError(getErrorMessage(caught, { context: 'update', fallback: 'Unable to retry the import.' }))
    }
  }

  const reset = () => {
    setStep(1)
    setFile(null)
    setUploadResult(null)
    setSheetStates({})
    setPreview(null)
    setSkipInvalid(false)
    setActionError(null)
    setRowOffset(0)
    setRowStatus('')
    setJobId(null)
    setPrepareState({ status: 'idle' })
    setSearchParams({})
    clearStoredWizardState()
  }

  const job = jobQuery.data
  const previewRows = rowsQuery.data?.rows ?? preview?.rows ?? []
  const previewRowTotal = rowsQuery.data?.total ?? preview?.rows.length ?? 0
  const terminal = job ? ['COMPLETED', 'PARTIAL', 'FAILED'].includes(job.status) : false

  return (
    <div className="space-y-6">
      <StepHeader step={step} />

      {actionError ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rejected-text/30 bg-rejected-bg p-4 text-sm text-rejected-text">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Upload an Excel workbook</CardTitle>
            <CardDescription>
              Import creates new products only. Existing SKUs are reported and skipped; nothing is updated.
              Large workbooks are prepared locally: embedded photos are removed in the browser and only the
              spreadsheet values are uploaded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="workbook-import-file" className="block text-sm font-medium text-text-primary">
                .xlsx file
              </label>
              <input
                id="workbook-import-file"
                type="file"
                accept=".xlsx"
                className="block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary file:mr-3 file:rounded-md file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-text-inverse"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null)
                  setPrepareState({ status: 'idle' })
                }}
              />
              <p className="text-xs text-text-secondary">
                Maximum 10 MB uploaded, 25 sheets, 10,000 rows. Embedded photos are removed locally before upload;
                formulas and error cells cannot be imported.
              </p>
              <div aria-live="polite" className="text-xs text-text-secondary">
                {prepareState.status === 'preparing' ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-3 animate-spin" /> Removing embedded images in your browser...
                  </span>
                ) : null}
                {prepareState.status === 'prepared' && prepareState.originalBytes !== undefined ? (
                  <span>
                    Prepared locally: {formatBytes(prepareState.originalBytes)} → {formatBytes(prepareState.uploadBytes ?? 0)}
                    {prepareState.removedEntries ? ` (${prepareState.removedEntries} embedded media entries removed)` : ''}
                    . Only values are uploaded.
                  </span>
                ) : null}
              </div>
            </div>
            <Button
              type="button"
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
                    </div>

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
                            className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Map columns</CardTitle>
              <CardDescription>
                Map each product field to an Excel column or an explicit constant. SKU and Name must be mapped.
                Price and Total Qty must be mapped or given a default.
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
                          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                          className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-text-primary focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600"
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
                      <summary className="cursor-pointer text-text-secondary">Preview first rows</summary>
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
            <Button type="button" onClick={() => void handlePreview()} disabled={previewMutation.isPending || includedCount === 0}>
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
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-text-secondary">Create</p>
                  <p className="text-2xl font-semibold text-approved-text">{preview.summary.create}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-text-secondary">Skip duplicate SKUs</p>
                  <p className="text-2xl font-semibold text-text-primary">{preview.summary.duplicate}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-text-secondary">Invalid</p>
                  <p className="text-2xl font-semibold text-rejected-text">{preview.summary.invalid}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-text-secondary">Ignored</p>
                  <p className="text-2xl font-semibold text-text-secondary">{preview.summary.skipped}</p>
                </div>
              </div>

              <p className="text-sm text-text-secondary">
                WordPress product sync is <strong>{preview.syncEnabled ? 'enabled' : 'disabled'}</strong> for this
                import. Categories are created locally only; no remote category is created.
              </p>

              {preview.summary.invalid > 0 ? (
                <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm text-text-primary">
                  <Checkbox checked={skipInvalid} onCheckedChange={(checked) => setSkipInvalid(checked === true)} />
                  <span>
                    Skip {preview.summary.invalid} invalid row{preview.summary.invalid === 1 ? '' : 's'} and import the
                    rest. Invalid rows are excluded from creation.
                  </span>
                </label>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="h-9 rounded-lg border border-border bg-background px-2 text-sm"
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

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wide text-text-secondary">
                    <tr>
                      <th scope="col" className="px-3 py-2">Sheet</th>
                      <th scope="col" className="px-3 py-2">Row</th>
                      <th scope="col" className="px-3 py-2">SKU</th>
                      <th scope="col" className="px-3 py-2">Status</th>
                      <th scope="col" className="px-3 py-2">Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => (
                      <tr key={`${row.sheetIndex}-${row.rowIndex}`} className="border-t border-border align-top">
                        <td className="px-3 py-2 text-text-secondary">{row.sheetName}</td>
                        <td className="px-3 py-2 font-mono text-text-secondary">{row.rowIndex}</td>
                        <td className="px-3 py-2 font-mono text-text-primary">{row.sku ?? '—'}</td>
                        <td className="px-3 py-2"><StatusBadge status={row.status} /></td>
                        <td className="px-3 py-2 text-xs text-rejected-text">
                          {row.errors.length > 0
                            ? row.errors.map((error) => `${error.field ? `${error.field}: ` : ''}${error.message}`).join('; ')
                            : '—'}
                        </td>
                      </tr>
                    ))}
                    {previewRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-sm text-text-secondary">
                          No rows match this filter.
                        </td>
                      </tr>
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
                  onClick={() => void handleCommit()}
                  disabled={commitMutation.isPending || preview.summary.create === 0}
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
            <div aria-live="polite" className="rounded-lg border border-border p-4">
              <p className="text-sm text-text-secondary">Status</p>
              <p className="text-xl font-semibold text-text-primary">
                {jobQuery.isLoading ? 'Loading...' : job?.status ?? 'Unknown'}
              </p>
              {job ? (
                <div className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
                  <span>Created: <strong>{job.rowCounts.created}</strong></span>
                  <span>Duplicates: <strong>{job.rowCounts.duplicate}</strong></span>
                  <span>Invalid: <strong>{job.rowCounts.invalid}</strong></span>
                  <span>Failed: <strong>{job.rowCounts.failed}</strong></span>
                </div>
              ) : null}
              {job?.status === 'PROCESSING' ? (
                <p className="mt-2 flex items-center gap-2 text-sm text-text-secondary">
                  <RefreshCw className="size-4 animate-spin" /> Importing rows...
                </p>
              ) : null}
            </div>

            {job && job.errorCount > 0 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void errorsMutation.mutateAsync(job.id)}
                disabled={errorsMutation.isPending}
              >
                <Download className="size-4" /> Download error report
              </Button>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {job && (job.status === 'PARTIAL' || job.status === 'FAILED') ? (
                <Button type="button" onClick={() => void handleRetry()} disabled={retryMutation.isPending}>
                  {retryMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                  Retry failed rows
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
