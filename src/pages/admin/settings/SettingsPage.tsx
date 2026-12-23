import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { NavLink, Navigate, useBeforeUnload, useBlocker, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { useAdminSettings, useUpdateSettings } from '@/hooks/useSettings'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import { getErrorMessage } from '@/lib/errors'
import { cleanSecretPatch, settingsFormSchema, settingsImpactText } from '@/lib/settingsForm'
import { cn } from '@/lib/utils'
import type { AdminSettings, ConnectionProvider, SecretPatch, SettingsData, SettingsSection } from '@/types/settings'
import { AccessFields, AccountingFields, GeneralFields } from './SettingsFields'
import { ConnectionFields } from './ConnectionFields'
import { SettingsHistoryPage } from './SettingsHistoryPage'

const sections = [{ id: 'general', label: 'General' }, { id: 'accounting', label: 'Accounting' }, { id: 'connections', label: 'Connections' }, { id: 'access', label: 'Access & diagnostics' }, { id: 'history', label: 'Change history' }] as const
type StoredSettingsDraft = { baselineVersion: number; values: Record<string, unknown> }
const safeSettingsValues = (section: SettingsSection, value: SettingsData[SettingsSection]): Record<string, unknown> => {
  const values = value as unknown as Record<string, unknown>
  if (section === 'connections') return { productSync: values.productSync }
  if (section === 'access') return { sessionSeconds: values.sessionSeconds }
  return values
}
const validateSettingsDraft = (value: unknown, section: SettingsSection): StoredSettingsDraft | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as StoredSettingsDraft
  if (!Number.isSafeInteger(candidate.baselineVersion) || candidate.baselineVersion < 0 || !candidate.values || typeof candidate.values !== 'object' || Array.isArray(candidate.values)) return null
  const allowed: Record<SettingsSection, string[]> = { general: ['appName', 'liveUpdates', 'inventoryAutosave', 'inventoryWorkbookColumns', 'inventoryHiddenCategoryIds'], accounting: ['enabled', 'autoInvoice', 'strictPosting', 'defaultCurrency', 'defaultTaxRate', 'paymentTermsDays', 'timezone'], connections: ['productSync'], access: ['sessionSeconds'] }
  return Object.keys(candidate.values).every((key) => allowed[section].includes(key)) ? candidate : null
}
function SettingsEditor({ initial, latest, section, reload }: { initial: AdminSettings; latest: AdminSettings; section: SettingsSection; reload: () => Promise<AdminSettings | undefined> }) {
  const initialDraft = useMemo(() => ({ baselineVersion: initial.version, values: safeSettingsValues(section, initial[section]) }), [initial, section])
  const validateDraft = useCallback((value: unknown) => {
    const draft = validateSettingsDraft(value, section)
    return draft && settingsFormSchema.safeParse({ ...initial, [section]: { ...initial[section], ...draft.values } }).success ? draft : null
  }, [initial, section])
  const [storedDraft, setStoredDraft, clearStoredDraft, storedDraftRestored] = usePageSessionState<StoredSettingsDraft>(`settings-draft:${section}`, initialDraft, true, validateDraft)
  const [baseline, setBaseline] = useState(initial)
  const form = useForm<SettingsData>({ defaultValues: initial, resolver: zodResolver(settingsFormSchema) })
  const mutation = useUpdateSettings()
  const [secrets, setSecrets] = useState<SecretPatch>({})
  const [proofs, setProofs] = useState<Partial<Record<ConnectionProvider, string>>>({})
  const [pending, setPending] = useState<SettingsData | null>(null)
  const [saveError, setSaveError] = useState('')
  const [saveNotice, setSaveNotice] = useState('')
  const hydrated = useRef(false)
  const resetting = useRef(false)
  const dirty = form.formState.isDirty || Object.keys(cleanSecretPatch(secrets)).length > 0
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useBeforeUnload(useCallback((event) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }, [dirty]))
  useEffect(() => {
    if (hydrated.current) return
    if (storedDraftRestored) {
      const current = safeSettingsValues(section, initial[section])
      if (JSON.stringify(storedDraft.values) !== JSON.stringify(current)) {
        setBaseline({ ...initial, version: storedDraft.baselineVersion })
        form.reset({ ...initial, [section]: { ...initial[section], ...storedDraft.values } } as AdminSettings, { keepDefaultValues: true })
      } else clearStoredDraft()
    }
    hydrated.current = true
  }, [clearStoredDraft, form, initial, section, storedDraft, storedDraftRestored])
  useEffect(() => {
    const subscription = form.watch((values) => {
      if (!hydrated.current || resetting.current) return
      const current = safeSettingsValues(section, (values[section] ?? baseline[section]) as SettingsData[SettingsSection])
      const original = safeSettingsValues(section, baseline[section])
      if (JSON.stringify(current) === JSON.stringify(original)) clearStoredDraft()
      else setStoredDraft({ baselineVersion: baseline.version, values: current })
    })
    return () => subscription.unsubscribe()
  }, [baseline, clearStoredDraft, form, section, setStoredDraft])
  const reset = (saved: AdminSettings) => {
    resetting.current = true
    form.reset(saved)
    setBaseline(saved)
    setSecrets({})
    setProofs({})
    setSaveError('')
    clearStoredDraft()
    queueMicrotask(() => { resetting.current = false })
  }
  const save = async (values: SettingsData, acknowledged: boolean) => {
    if (latest.version !== baseline.version) {
      const message = 'Settings changed elsewhere. Your retained edits are based on an older version; reload saved values before saving.'
      setSaveError(message)
      throw new Error(message)
    }
    setSaveError(''); setSaveNotice('')
    try {
      const saved = await mutation.mutateAsync({ section, payload: { version: baseline.version, values: values[section], ...(section === 'connections' ? { secrets: cleanSecretPatch(secrets), testProofs: proofs } : {}), acknowledgeImpact: acknowledged } })
      if (!('accounting' in saved)) throw new Error('The full settings response is unavailable. Reload before continuing.')
      reset(saved); setPending(null); setSaveNotice('Changes saved'); toast.success('Changes saved'); mutation.reset()
    } catch (error) {
      setSaveError(getErrorMessage(error))
      const saved = await reload().catch(() => undefined)
      if (saved && saved.version !== baseline.version) setSaveError('The saved revision changed. Your edits are still here. Reload saved values before trying again; do not repeat a credential change blindly.')
      throw error
    }
  }
  const submit = (values: SettingsData) => {
    if (latest.version !== baseline.version) { setSaveError('Settings changed elsewhere. Reload saved values before saving; your draft remains here.'); return }
    if (settingsImpactText(baseline, values, section, cleanSecretPatch(secrets)).length) setPending(values)
    else void save(values, false).catch(() => undefined)
  }
  return <FormProvider {...form}><form onSubmit={form.handleSubmit(submit)} className="space-y-6" noValidate>
    <div><h2 className="text-lg font-semibold">{sections.find((item) => item.id === section)?.label}</h2><p className="mt-1 text-xs text-text-secondary">Last saved: {new Date(baseline.updatedAt).toLocaleString()} · {baseline.updatedByName || baseline.updatedBy || 'Initial setup'}</p></div>
    {latest.version !== baseline.version ? <p role="status" className="rounded-lg border border-warning bg-pending-bg p-3 text-sm">Settings changed elsewhere. Your edits have not been replaced. Discard changes to load the latest saved values.</p> : null}
    <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">{section === 'general' ? <GeneralFields /> : null}{section === 'accounting' ? <AccountingFields ledgerCurrency={baseline.ledgerCurrency} /> : null}{section === 'access' ? <AccessFields /> : null}{section === 'connections' ? <ConnectionFields baseline={baseline} secrets={secrets} onSecrets={setSecrets} onProofs={setProofs} /> : null}</fieldset>
    {saveError ? <div role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm"><p>{saveError}</p><Button type="button" variant="secondary" className="mt-2" onClick={() => { void reload().then((saved) => { if (saved) reset(saved) }).catch((error) => setSaveError(getErrorMessage(error))) }}>Reload saved values</Button></div> : null}
    <p role="status" className="text-sm text-text-secondary">{saveNotice || (dirty ? 'Unsaved changes' : 'No unsaved changes')}</p>
    <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4"><Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => { reset(latest); setSaveNotice('Changes discarded') }}>Discard changes</Button><Button type="submit" disabled={mutation.isPending || latest.version !== baseline.version}>{mutation.isPending ? 'Saving…' : 'Save changes'}</Button></div>
    <ConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null) }} title="Review settings changes" description={<ul className="list-disc space-y-2 ps-4">{pending ? settingsImpactText(baseline, pending, section, cleanSecretPatch(secrets)).map((item) => <li key={item}>{item}</li>) : null}</ul>} confirmLabel="Save confirmed changes" variant="warning" isLoading={mutation.isPending} onConfirm={async () => { if (pending) await save(pending, true) }} />
    <ConfirmDialog open={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset() }} title="Discard unsaved changes?" description="Your changes have not been saved. Stay on this page to keep editing, or discard them and leave." confirmLabel="Discard changes and leave" variant="warning" onConfirm={() => { if (blocker.state === 'blocked') { clearStoredDraft(); blocker.proceed() } }} />
  </form></FormProvider>
}
export function SettingsPage() {
  const { section = 'general' } = useParams()
  const navigate = useNavigate()
  const query = useAdminSettings()
  if (!sections.some((item) => item.id === section)) return <Navigate to="/admin/settings/general" replace />
  return <div className="space-y-5"><PageHeader title="Settings" subtitle="Manage how Verde works for your team." />
    <div className="grid min-w-0 gap-5 lg:grid-cols-[12rem_minmax(0,1fr)]"><nav aria-label="Settings sections" className="hidden space-y-1 lg:block">{sections.map((item) => <NavLink key={item.id} to={`/admin/settings/${item.id}`} className={({ isActive }) => cn('block rounded-lg px-3 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-600', isActive ? 'bg-approved-bg text-approved-text' : 'text-text-secondary hover:bg-surface-raised')}>{item.label}</NavLink>)}</nav>
      <label className="block space-y-2 text-sm lg:hidden"><span className="font-medium">Settings section</span><select className="min-h-11 w-full rounded-lg border border-border bg-surface-raised px-3" value={section} onChange={(event) => navigate(`/admin/settings/${event.target.value}`)}>{sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <section className="min-w-0 rounded-xl border border-border bg-surface-raised p-4 sm:p-6">{section === 'history' ? <SettingsHistoryPage /> : query.isPending ? <p role="status" className="animate-pulse py-12 text-sm text-text-secondary">Loading saved settings…</p> : query.isError ? <div role="alert" className="space-y-3"><p>{getErrorMessage(query.error)}</p><Button variant="secondary" onClick={() => void query.refetch()}>Try again</Button></div> : query.data ? <SettingsEditor key={section} initial={query.data} latest={query.data} section={section as SettingsSection} reload={async () => (await query.refetch()).data} /> : null}</section>
    </div><p className="text-xs text-text-secondary">Database access, security keys, network controls, and build details are managed by deployment—not on this page.</p>
  </div>
}
