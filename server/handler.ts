import { change, empty, Problem, snapshot, type State } from '../src/model.ts'
type Actor = { id: string }
type Storage = {
  read: () => Promise<{ data: State; etag: string } | null>
  save: (state: State, etag?: string) => Promise<boolean>
}
export function response(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Cookie',
    },
  })
}
export function checkPost(req: Request) {
  if (req.method !== 'POST') throw new Problem('허용되지 않은 요청입니다.', 405)
  if (
    req.headers.get('origin') !== new URL(req.url).origin ||
    req.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    throw new Problem('요청 출처를 확인해 주세요.', 403)
}
// Serialize mutations in one worker. Conditional ETags also guard against other workers.
let writes = Promise.resolve()
export async function handle(
  req: Request,
  who: () => Promise<Actor | null>,
  init: () => Storage,
  seed: () => State = empty,
) {
  try {
    if (!['GET', 'POST'].includes(req.method)) throw new Problem('허용되지 않은 요청입니다.', 405)
    if (req.method === 'POST') checkPost(req)
    const user = await who()
    if (!user?.id) throw new Problem('직원 로그인이 필요합니다.', 401)
    const admin = true
    const store = init()
    let action: import('../src/model.ts').Action | undefined
    if (req.method === 'POST') {
      const body = await req.text()
      if (Buffer.byteLength(body) > 4_000_000) throw new Problem('파일이 너무 큽니다.', 413)
      try {
        action = JSON.parse(body)
      } catch {
        throw new Problem('올바른 JSON이 아닙니다.')
      }
    }
    async function apply(uid: string) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const current = await store.read()
        const state = current?.data ?? seed()
        let added
        if (req.method === 'POST') {
          if (!action) throw new Problem('요청 형식이 올바르지 않습니다.')
          added = change(state, uid, admin, action)
          const oldPrefs = Object.keys(state.prefs)
          for (const id of oldPrefs.slice(0, Math.max(0, oldPrefs.length - 150)))
            delete state.prefs[id]
          if (state.rows.length > 2000 || Buffer.byteLength(JSON.stringify(state)) > 3_900_000)
            throw new Problem('게시판 용량을 초과했습니다. 백업 후 오래된 글을 정리해 주세요.', 413)
          if (!(await store.save(state, current?.etag))) continue
        }
        return response(snapshot(state, uid, admin, 'AI사업팀 공용 게시판', added))
      }
      throw new Problem('다른 직원이 저장하고 있습니다. 잠시 후 다시 시도해 주세요.', 409)
    }
    if (req.method === 'GET') return await apply(user.id)
    const result = writes.then(() => apply(user.id))
    writes = result.then(
      () => undefined,
      () => undefined,
    )
    return await result
  } catch (e) {
    if (e instanceof Problem) return response({ error: e.message }, e.status)
    return response({ error: '팀 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, 503)
  }
}
