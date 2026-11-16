import { useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { SettingInput, SettingToggle } from './SettingsFields'
import { testSettingsConnection } from '@/api/settings.api'
import { cleanSecretPatch } from '@/lib/settingsForm'
import { getErrorMessage } from '@/lib/errors'
import { apiClient } from '@/api/client'
import type { AdminSettings, ConnectionProvider, ConnectionTest, SecretName, SecretPatch, SettingsData } from '@/types/settings'

const secretLabels: Record<SecretName, string> = { consumerKey: 'Consumer key', consumerSecret: 'Consumer secret', webhookSecret: 'Webhook signing secret', mediaPassword: 'Application password' }
interface Props { baseline: AdminSettings; secrets: SecretPatch; onSecrets: (value: SecretPatch) => void; onProofs: (value: Partial<Record<ConnectionProvider, string>>) => void }
export function ConnectionFields({ baseline, secrets, onSecrets, onProofs }: Props) {
  const form = useFormContext<SettingsData>()
  const values = form.watch('connections')
  const [editing, setEditing] = useState<Partial<Record<SecretName, boolean>>>({})
  const [removing, setRemoving] = useState<SecretName | null>(null)
  const [testing, setTesting] = useState<ConnectionProvider | null>(null)
  const [results, setResults] = useState<Partial<Record<ConnectionProvider, { input: string; result: ConnectionTest }>>>({})
  const inputKey = JSON.stringify([values.storeUrl, values.mediaUsername, secrets])
  const changeSecret = (key: SecretName, value: string | null) => { onSecrets({ ...secrets, [key]: value }); onProofs({}) }
  const webhookUrl = `${apiClient.defaults.baseURL?.replace(/\/$/, '') ?? '/api/v1'}/webhooks/woocommerce`
  const test = async (provider: ConnectionProvider) => {
    setTesting(provider)
    try {
      const result = await testSettingsConnection(provider, { version: baseline.version, values, secrets: cleanSecretPatch(secrets) })
      const next = { ...results, [provider]: { input: inputKey, result } }
      setResults(next)
      onProofs(Object.fromEntries(Object.entries(next).filter(([, item]) => item.input === inputKey && item.result.proof).map(([name, item]) => [name, item.result.proof!])))
    } catch (error) { toast.error(getErrorMessage(error)) }
    finally { setTesting(null) }
  }
  const secret = (name: SecretName) => <div className="space-y-2" key={name}>
    <div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor={`secret-${name}`} className="text-sm font-medium">{secretLabels[name]}</label><span className="text-sm text-text-secondary">{secrets[name] === null ? 'Will be removed' : baseline.secrets[name] ? 'Configured' : 'Not configured'}</span></div>
    {editing[name] || !baseline.secrets[name] ? <Input id={`secret-${name}`} type="password" autoComplete="new-password" value={secrets[name] ?? ''} onChange={(event) => changeSecret(name, event.target.value)} placeholder="Enter a new value; blank keeps the current value" /> : null}
    <div className="flex flex-wrap gap-2">{baseline.secrets[name] && !editing[name] ? <Button type="button" variant="secondary" onClick={() => setEditing({ ...editing, [name]: true })}>Replace {secretLabels[name].toLowerCase()}</Button> : null}{baseline.secrets[name] ? <Button type="button" variant="ghost" onClick={() => setRemoving(name)}>Remove {secretLabels[name].toLowerCase()}</Button> : null}</div>
  </div>
  const testArea = (provider: ConnectionProvider) => {
    const stored = results[provider]
    const changed = values.storeUrl !== baseline.connections.storeUrl || values.mediaUsername !== baseline.connections.mediaUsername || Object.keys(secrets).length > 0
    const result: ConnectionTest = stored?.input === inputKey ? stored.result : changed ? { status: 'Not tested' } : baseline.connectionTests[provider]
    return <div className="space-y-2"><Button type="button" variant="secondary" disabled={testing !== null} onClick={() => void test(provider)}>{testing === provider ? 'Testing…' : provider === 'store' ? 'Test store access' : 'Test media access'}</Button><p role="status" className="text-sm text-text-secondary">{result.status}{result.testedAt ? ` · ${new Date(result.testedAt).toLocaleString()}` : ''}{result.message ? ` — ${result.message}` : ''}</p></div>
  }
  return <div className="space-y-7" onChange={(event) => { if ((event.target as HTMLInputElement).name !== 'connections.productSync') onProofs({}) }}>
    <SettingInput name="connections.storeUrl" label="Store address" type="url" hint="HTTPS address. Changing stores after data is linked requires separate data remapping." />
    <section className="space-y-4"><h3 className="font-medium">Store API</h3>{secret('consumerKey')}{secret('consumerSecret')}{testArea('store')}</section>
    <section className="space-y-4"><h3 className="font-medium">Incoming webhooks</h3>{secret('webhookSecret')}<div className="space-y-2"><p className="text-sm font-medium">Webhook URL</p><p className="break-all rounded-lg bg-surface p-3 text-sm">{webhookUrl}</p><Button type="button" variant="secondary" onClick={() => { void navigator.clipboard.writeText(webhookUrl).then(() => toast.success('Webhook URL copied')).catch(() => toast.error('Unable to copy. Select and copy the URL instead.')) }}>Copy webhook URL</Button></div><p className="text-sm text-text-secondary">Set the same secret in your store. Connection tests cannot prove incoming webhook delivery; check a real delivery separately.</p></section>
    <section className="space-y-4"><h3 className="font-medium">WordPress image uploads</h3><SettingInput name="connections.mediaUsername" label="WordPress username" />{secret('mediaPassword')}{testArea('media')}</section>
    <SettingToggle name="connections.productSync" label="Sync product changes to the store" hint="Test store access before enabling. Saving does not import or publish existing products. Removing required API credentials also turns this off." />
    <Link className="inline-block text-sm underline" to="/admin/products">View products and sync status</Link>
    <div className="rounded-lg border border-border p-4"><p className="text-sm font-medium">Google Sheets · Unavailable</p><p className="mt-1 text-sm text-text-secondary">Google Sheets sync is not supported by this server.</p></div>
    <ConfirmDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null) }} title="Remove this credential?" description="The saved value cannot be recovered here. Changes apply only after you save this section. Removing a required API credential also turns outgoing sync off." confirmLabel="Remove credential" variant="warning" onConfirm={() => { if (removing) { changeSecret(removing, null); if (removing === 'consumerKey' || removing === 'consumerSecret') form.setValue('connections.productSync', false, { shouldDirty: true }) } setRemoving(null) }} />
  </div>
}
