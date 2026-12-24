/**
 * What the server log says about a thrown error: its name, and the database's five-character error
 * code when there is one. Never the message.
 */
export function errorName(e: unknown): string {
  if (!(e instanceof Error)) return 'error'
  const code = (e as { code?: unknown }).code ?? (e.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? `${e.name} ${code}` : e.name
}
