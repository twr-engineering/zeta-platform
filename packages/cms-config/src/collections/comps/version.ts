import type { Field } from 'payload'

/**
 * Optimistic version (v2 PRD part 02 §1, part 03 §9). A BEFORE UPDATE trigger in the comps v2
 * migration adds 1 on every change, whatever Payload sends; apps/comps compares it inside the
 * write's transaction and answers 409 `version_conflict`.
 */
export const versionField: Field = { name: 'version', type: 'number', required: true, defaultValue: 1, admin: { readOnly: true, position: 'sidebar' } }
