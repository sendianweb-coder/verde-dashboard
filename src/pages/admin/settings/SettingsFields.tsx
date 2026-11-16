import { useState } from 'react'
import { Controller, useFormContext } from 'react-hook-form'
import type { Path } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import type { SettingsData } from '@/types/settings'

export function SettingInput({ name, label, hint, type = 'text', list }: { name: Path<SettingsData>; label: string; hint?: string; type?: 'text' | 'number' | 'url'; list?: string }) {
  const form = useFormContext<SettingsData>()
  const error = form.getFieldState(name, form.formState).error
  return <div className="min-w-0 space-y-1.5">
    <label className="block text-sm font-medium text-text-primary" htmlFor={name}>{label}</label>
    <Input id={name} type={type} list={list} {...form.register(name, type === 'number' ? { valueAsNumber: true } : {})} aria-invalid={Boolean(error)} aria-describedby={`${name}-hint ${name}-error`} className="text-base sm:text-sm" />
    <p id={`${name}-hint`} className="text-sm text-text-secondary">{hint}</p>
    <p id={`${name}-error`} className="text-sm text-destructive">{error?.message}</p>
  </div>
}
export function SettingToggle({ name, label, hint }: { name: Path<SettingsData>; label: string; hint: string }) {
  const { register } = useFormContext<SettingsData>()
  return <div className="space-y-1">
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-text-primary"><input type="checkbox" {...register(name)} aria-describedby={`${name}-hint`} className="size-5 shrink-0 accent-brand-600" />{label}</label>
    <p id={`${name}-hint`} className="ps-8 text-sm text-text-secondary">{hint}</p>
  </div>
}
export function GeneralFields() {
  return <div className="space-y-6">
    <SettingInput name="general.appName" label="Application name" hint="Shown on the login screen." />
    <SettingToggle name="general.liveUpdates" label="Enable live updates" hint="Requires a reachable live-update connection. Existing role permissions still apply." />
    <SettingToggle name="general.inventoryAutosave" label="Save inventory edits automatically" hint="Conflicts and pending image uploads still need attention. Turning this off keeps your edits and manual saving available." />
  </div>
}
export function AccountingFields({ ledgerCurrency }: { ledgerCurrency: string }) {
  const { watch } = useFormContext<SettingsData>()
  const currency = watch('accounting.defaultCurrency')
  const timezone = watch('accounting.timezone')
  let preview = 'Choose a valid timezone'
  try { preview = new Intl.DateTimeFormat('en-US', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date()) } catch { /* Inline validation explains invalid zones. */ }
  return <div className="space-y-6">
    <SettingToggle name="accounting.enabled" label="Enable accounting" hint="Required accounts must be set up first. Disabling does not delete records, but new operations will skip accounting." />
    <SettingToggle name="accounting.autoInvoice" label="Create invoice drafts for new orders" hint="Accounting must be enabled. Older orders are never retroactively invoiced." />
    <SettingToggle name="accounting.strictPosting" label="Stop operations when accounting fails" hint="When off, operations may finish without a journal entry; posting failures are recorded for follow-up." />
    <section className="space-y-4"><h3 className="font-medium">Invoice defaults</h3>
      <div className="grid gap-4 sm:grid-cols-2"><SettingInput name="accounting.defaultCurrency" label="Default invoice currency" hint="Three uppercase letters, such as QAR or USD. New drafts only." /><SettingInput name="accounting.defaultTaxRate" label="Default tax (%)" hint="0–100. New lines only; explicit 0% remains zero." /><SettingInput name="accounting.paymentTermsDays" type="number" label="Payment terms (days)" hint="Due date is set when an invoice is issued. Issued invoices do not change." /></div>
      <p className="text-sm text-text-secondary">Ledger currency: <strong>{ledgerCurrency}</strong> (fixed; not changed here).</p>
      {currency !== ledgerCurrency ? <p role="status" className="rounded-lg border border-warning bg-pending-bg p-3 text-sm text-pending-text">New drafts may use {currency}, but cannot be issued into the {ledgerCurrency} ledger. Currency conversion is not supported.</p> : null}
    </section>
    <SettingInput name="accounting.timezone" label="Accounting timezone" list="settings-timezones" hint={`Current local time: ${preview}. Used for future numbering and date views; old numbers stay unchanged.`} />
    <datalist id="settings-timezones">{['UTC', ...Intl.supportedValuesOf('timeZone')].map((zone) => <option key={zone} value={zone} />)}</datalist>
  </div>
}
export function AccessFields() {
  const [unit, setUnit] = useState(3600)
  const form = useFormContext<SettingsData>()
  return <div className="space-y-6">
    <Controller name="access.sessionSeconds" control={form.control} render={({ field, fieldState }) => <div className="space-y-2">
      <label htmlFor="session-length" className="block text-sm font-medium">Session length</label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><Input id="session-length" ref={field.ref} type="number" step="any" min={900 / unit} max={2592000 / unit} value={Number.isFinite(field.value) ? field.value / unit : ''} onBlur={field.onBlur} onChange={(event) => field.onChange(event.target.value === '' ? NaN : Number(event.target.value) * unit)} aria-invalid={Boolean(fieldState.error)} aria-describedby="session-length-hint session-length-error" /><select aria-label="Session length unit" className="rounded-lg border border-border bg-background px-3" value={unit} onChange={(event) => setUnit(Number(event.target.value))}><option value={60}>Minutes</option><option value={3600}>Hours</option><option value={86400}>Days</option></select></div>
      <p id="session-length-hint" className="text-sm text-text-secondary">15 minutes–30 days. New logins only; existing sessions keep their original expiry.</p><p id="session-length-error" className="text-sm text-destructive">{fieldState.error?.message}</p>
    </div>} />
    <details className="rounded-lg border border-border p-4"><summary className="cursor-pointer text-sm font-medium">Advanced diagnostics</summary><div className="mt-4 space-y-3"><SettingInput name="access.errorEndpoint" label="Error-report destination" type="url" hint="Optional approved HTTPS address, without query parameters or private keys. Leave blank to turn remote reporting off." /><p className="text-sm text-text-secondary">Sanitised browser errors may contain operational context. Confirm that this destination is authorised to receive them. Hosting CSP/CORS rules may still prevent delivery.</p></div></details>
  </div>
}
