/**
 * One road to the database for the whole app. Many small parts of a screen ask for the same thing at the same moment (who is the
 * reader, a face, a count); on a busy minute those copies fill the few connections there are and everybody waits. So:
 * 1. equal questions share one request, and its answer for a few seconds;
 * 2. all questions about the reader's own account are one question;
 * 3. a question that gets no answer ends, so that the screen can say so and offer to try again.
 * Anything that is sent (saved, approved, deleted) forgets the kept answers at once.
 */
const KEEP_MS = 3_000
const KEEP_ACCOUNT_MS = 20_000
const GIVE_UP_MS = 20_000

const READS = /\/rest\/v1\/rpc\/(get|list|count|search|find|my)_/
const ACCOUNT = '/rest/v1/profiles'
const ACCOUNT_COLUMNS = ['id', 'email', 'display_name', 'avatar_url', 'role', 'is_primary_admin', 'account_status', 'linked_person_id']

const answers = new Map<string, Promise<Response>>()
let generation = 0

export function forgetAnswers() {
  generation += 1
  answers.clear()
}

/** `role` here and `role,account_status` there become the same request for the whole account row. */
function accountUrl(url: URL) {
  if (!url.pathname.endsWith(ACCOUNT)) return false
  const keys = [...url.searchParams.keys()].sort().join()
  const columns = (url.searchParams.get('select') ?? '').split(',')
  if (keys !== 'id,select' || !url.searchParams.get('id')?.startsWith('eq.') || !columns.every((column) => ACCOUNT_COLUMNS.includes(column))) return false
  url.searchParams.set('select', ACCOUNT_COLUMNS.join())
  return true
}

export async function appFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const plain = !(input instanceof Request) && !init.signal
  const text = String(input instanceof Request ? input.url : input)
  const fromTables = text.includes('/rest/v1/')
  const reading = fromTables && (method === 'GET' || (method === 'POST' && READS.test(text)))

  if (!reading) {
    const changes = method !== 'GET' && method !== 'HEAD' && !text.includes('/object/list/')
    if (!changes) return fetch(input, init)
    try { return await fetch(input, init) } finally { forgetAnswers() }
  }
  if (!plain || (init.body && typeof init.body !== 'string')) return fetch(input, init)

  const url = new URL(text)
  const account = method === 'GET' && accountUrl(url)
  const headers = new Headers(init.headers)
  const key = [method, url, headers.get('authorization'), headers.get('accept'), headers.get('prefer'), headers.get('range'), init.body ?? ''].join('\n')
  const waiting = answers.get(key)
  if (waiting) return (await waiting).clone()

  const stop = new AbortController()
  const timer = window.setTimeout(() => stop.abort(new DOMException('No answer in time', 'TimeoutError')), GIVE_UP_MS)
  const born = generation
  const request = fetch(url, { ...init, signal: stop.signal })
    .then(async (answer) => new Response(answer.status === 204 ? null : await answer.blob(), { status: answer.status, statusText: answer.statusText, headers: answer.headers }))
    .finally(() => window.clearTimeout(timer))
  answers.set(key, request)
  const forget = () => { if (answers.get(key) === request) answers.delete(key) }
  request.then((answer) => { if (answer.ok && born === generation) window.setTimeout(forget, account ? KEEP_ACCOUNT_MS : KEEP_MS); else forget() }, forget)
  return (await request).clone()
}
