import assert from 'node:assert/strict'
import type { CaptureResult } from 'posthog-js'
import { isPostHogConfigured, sanitizePostHogEvent } from './analytics.ts'

assert.equal(isPostHogConfigured('false', 'project-token', 'https://us.i.posthog.com'), false)
assert.equal(isPostHogConfigured('true', undefined, 'https://us.i.posthog.com'), false)
assert.equal(isPostHogConfigured('true', 'project-token', ''), false)
assert.equal(isPostHogConfigured('true', ' project-token ', 'https://us.i.posthog.com'), true)
assert.equal(isPostHogConfigured('true', 'project-token', 'javascript:alert(1)'), false)
assert.equal(isPostHogConfigured('true', 'project-token', 'https:collector.example.test'), false)
assert.equal(isPostHogConfigured('true', 'project-token', 'https://example.test/?query=1'), false)
assert.equal(isPostHogConfigured('true', 'project-token', 'https://example.test/path'), false)

const event = {
  uuid: 'event-uuid',
  event: 'request_submission_succeeded',
  $set: { email: 'private@example.test' },
  $set_once: { name: 'Private User' },
  $unset: ['phone'],
  properties: {
    token: 'project-token',
    distinct_id: 'ephemeral-anonymous-id',
    $process_person_profile: false,
    $current_url: 'https://example.test/request?email=private@example.test',
    $raw_user_agent: 'private browser metadata',
    $session_id: 'session-id',
    notes: 'private request notes',
  },
} satisfies CaptureResult

const sanitized = sanitizePostHogEvent(event)
assert.deepEqual(sanitized, {
  uuid: 'event-uuid',
  event: 'request_submission_succeeded',
  properties: {
    token: 'project-token',
    distinct_id: 'ephemeral-anonymous-id',
    $process_person_profile: false,
  },
})
assert.equal(event.properties.notes, 'private request notes', 'sanitizing leaves the original SDK payload unchanged')

console.log('analytics privacy checks passed')
