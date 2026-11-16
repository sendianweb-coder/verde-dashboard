import type { RuntimeSettings } from '@/types/settings'

let current: RuntimeSettings | undefined
export function setRuntimePreferences(value: RuntimeSettings | undefined) { current = value }
export function getRuntimePreferences() { return current }

export function sanitiseDiagnosticText(value: string): string {
  return value.replace(/https?:\/\/[^\s)]+/g, (raw) => {
    try { const url = new URL(raw); return `${url.origin}${url.pathname}` } catch { return '[redacted URL]' }
  }).replace(/\b(Bearer\s+)[\w.+/-]+/gi, '$1[redacted]').replace(/\b(password|secret|token|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[redacted email]')
}
