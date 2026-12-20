import assert from 'node:assert/strict'
import { AxiosError, AxiosHeaders } from 'axios'
import { getErrorMessage } from './errors.ts'

const apiError = (status: number, data: unknown) => new AxiosError('Request failed', undefined, undefined, undefined, {
  status,
  data,
  statusText: '',
  headers: {},
  config: { headers: new AxiosHeaders() },
})

// Both project forms pass this helper's result directly to toast.error.
for (const context of ['create', 'update'] as const) {
  assert.equal(getErrorMessage(apiError(409, {
    success: false,
    error: 'Project name already exists',
    code: 'PROJECT_NAME_EXISTS',
  }), { context }), 'Project name already exists')

  assert.equal(getErrorMessage(apiError(500, {
    success: false,
    error: 'Internal Server Error',
    code: 'INTERNAL_ERROR',
  }), { context }), 'Server error. Please try again in a moment.')
}

console.log('project error toast message checks passed')
