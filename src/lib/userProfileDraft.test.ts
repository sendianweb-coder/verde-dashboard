import assert from 'node:assert/strict'
import { createUserProfileDraft, hasUserProfileBaselineConflict, hasUserProfileChanges, validateUserProfileDraft } from './userProfileDraft.ts'
import type { User } from '../types/user.ts'

const profile: User = {
  id: 'user-1', name: 'Alex Green', email: 'alex@example.com', role: 'EMPLOYEE', isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
}
const draft = createUserProfileDraft(profile)
assert.equal(validateUserProfileDraft(draft)?.values.name, profile.name)
assert.equal(hasUserProfileChanges(draft), false)
assert.equal(hasUserProfileBaselineConflict(draft, profile), false)

const edited = { ...draft, values: { ...draft.values, name: 'Alex Rivera' } }
assert.equal(hasUserProfileChanges(edited), true)
assert.equal(hasUserProfileBaselineConflict(edited, profile), false)
assert.equal(hasUserProfileBaselineConflict(edited, { ...profile, updatedAt: '2026-03-02T00:00:00.000Z' }), true)
assert.equal(hasUserProfileBaselineConflict(edited, { ...profile, role: 'ADMIN' }), true)
assert.equal(validateUserProfileDraft({ ...draft, password: 'should never be a profile draft field' }), null, 'unexpected draft shapes must not be accepted')
assert.equal(validateUserProfileDraft({ ...draft, values: { ...draft.values, role: 'ROOT' } }), null)

console.log('user profile draft checks passed')
