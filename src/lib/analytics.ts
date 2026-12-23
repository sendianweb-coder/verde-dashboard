import type { CaptureResult } from 'posthog-js'

export type AnalyticsEvent =
  | 'request_workflow_started'
  | 'request_submission_succeeded'
  | 'request_submission_failed'
  | 'inventory_grid_opened'

let postHogReady: Promise<typeof import('posthog-js')['default'] | null> | null = null

export function isPostHogConfigured(enabled: string | undefined, projectToken: string | undefined, host: string | undefined) {
  if (enabled !== 'true' || !projectToken?.trim() || !host?.trim()) return false

  try {
    const value = host.trim()
    const url = new URL(value)
    return /^https?:\/\//i.test(value) && (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash
  } catch {
    return false
  }
}

export function sanitizePostHogEvent(event: CaptureResult): CaptureResult {
  return {
    uuid: event.uuid,
    event: event.event,
    ...(event.timestamp ? { timestamp: event.timestamp } : {}),
    properties: {
      token: event.properties.token,
      distinct_id: event.properties.distinct_id,
      $process_person_profile: false,
    },
  }
}

export function initializePostHog(enabled: string | undefined, projectToken: string | undefined, host: string | undefined) {
  const token = projectToken?.trim()
  const apiHost = host?.trim()
  if (!isPostHogConfigured(enabled, token, apiHost) || !token || !apiHost) return

  postHogReady = import('posthog-js').then(({ default: posthog }) => {
    posthog.init(token, {
    api_host: apiHost,
    autocapture: false,
    rageclick: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    capture_exceptions: false,
    capture_performance: false,
    persistence: 'memory',
    person_profiles: 'never',
    save_referrer: false,
    save_campaign_params: false,
    advanced_disable_flags: true,
    disable_surveys: true,
    disable_conversations: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
      before_send: sanitizePostHogEvent,
    })
    return posthog
  }).catch(() => {
    console.warn('[PostHog] Analytics could not be initialized.')
    return null
  })
}

export function trackAnalyticsEvent(event: AnalyticsEvent) {
  void postHogReady?.then((posthog) => {
    try {
      posthog?.capture(event)
    } catch {
      console.warn('[PostHog] Analytics event could not be queued.')
    }
  })
}
