import { change, empty, Problem, snapshot, type State } from '../src/model.ts'
type Actor = { id: string; email?: string; roles?: string[]; confirmedAt?: string }
type Storage = {
  read: () => Promise<{ data: State; etag: string } | null>
  save: (state: State, etag?: string) => Promise<boolean>
}
function response(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Cookie',
    },
  })
}
export async function handle(
  req: Request,
  who: () => Promise<Actor | null>,
  init: () => Storage,
  seed: () => State = empty,
) {
  try {
    if (!['GET', 'POST'].includes(req.method)) throw new Problem('허용되지 않은 요청입니다.', 405)
    if (
      req.method === 'POST' &&
      (req.headers.get('origin') !== new URL(req.url).origin ||
        req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    )
      throw new Problem('요청 출처를 확인해 주세요.', 403)
    const user = await who()
    if (!user?.id) throw new Problem('직원 로그인이 필요합니다.', 401)
    const admin = !!user.roles?.includes('support-admin')
    if (!user.confirmedAt || (!admin && !user.roles?.includes('support')))
      throw new Problem('이메일 인증 및 지원팀 권한을 확인해 주세요.', 403)
    const store = init()
    let action
    if (req.method === 'POST') {
      const body = await req.text()
      if (Buffer.byteLength(body) > 4_000_000) throw new Problem('파일이 너무 큽니다.', 413)
      try {
        action = JSON.parse(body)
      } catch {
        throw new Problem('올바른 JSON이 아닙니다.')
      }
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await store.read()
      const state = current?.data ?? seed()
      let added
      if (req.method === 'POST') {
        added = change(state, user.id, admin, action)
        if (state.rows.length > 2000 || Buffer.byteLength(JSON.stringify(state)) > 3_900_000)
          throw new Problem('게시판 용량을 초과했습니다. 백업 후 오래된 글을 정리해 주세요.', 413)
        if (!(await store.save(state, current?.etag))) continue
      }
      return response(snapshot(state, user.id, admin, user.email ?? '지원팀', added))
    }
    throw new Problem('다른 직원이 저장하고 있습니다. 잠시 후 다시 시도해 주세요.', 409)
  } catch (e) {
    if (e instanceof Problem) return response({ error: e.message }, e.status)
    return response({ error: '팀 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, 503)
  }
}
