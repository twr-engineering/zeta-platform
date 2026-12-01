/** Error codes and HTTP statuses of app PRD §14.1 (no Next imports, so scripts and tests can use them). */
export type ApiErrorCode =
  | 'bad_request'
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'version_conflict'
  | 'status_changed'
  | 'duplicate_warning'
  | 'sale_already_entered'
  | 'validation'
  | 'too_large'
  | 'rate_limited'
  | 'unavailable'
  | 'server'

export const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthenticated: 401,
  invalid_credentials: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  version_conflict: 409,
  status_changed: 409,
  duplicate_warning: 409,
  sale_already_entered: 409,
  validation: 422,
  too_large: 413,
  rate_limited: 429,
  unavailable: 503,
  server: 500,
}
