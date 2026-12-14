import { change, empty, snapshot, Problem, type Action, type Snapshot, type State } from './model'
export const demo = import.meta.env.MODE === 'standalone'
export const team = !demo
let memory: State | undefined
function localState() {
  if (memory) return memory
  const state = empty()
  const data = JSON.parse(document.getElementById('seed')?.textContent || '{"rows":[]}')
  if (data.rows?.length) {
    change(state, 'local', true, { kind: 'import', drafts: data.rows })
    state.prefs.local = {
      stars: [0, 2, 6].flatMap((i) => (state.rows[i] ? [state.rows[i].id] : [])),
      history: [],
    }
  }
  memory = state
  return state
}
export async function api(action?: Action): Promise<Snapshot> {
  if (!team) {
    const state = structuredClone(localState())
    const added = action ? change(state, 'local', true, action) : undefined
    memory = state
    return snapshot(state, 'local', true, '로컬 미리보기', added)
  }
  return request('board', action)
}
export function access(action?: {
  op: 'logout' | 'login' | 'setup'
  password?: string
  activation?: string
}): Promise<{ configured?: boolean; canSetup?: boolean }> {
  return request('session', action)
}
async function request(name: string, action?: unknown) {
  const res = await fetch('/.netlify/functions/' + name, {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(20000),
    ...(action
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action),
        }
      : {}),
  })
  if (res.status === 429) throw new Problem('요청이 많습니다. 1분 뒤 다시 시도해 주세요.', 429)
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Problem('서버 설정을 확인해 주세요. Netlify Functions가 필요합니다.', 503)
  const body = await res.json()
  if (!res.ok) throw new Problem(body.error || '요청을 처리할 수 없습니다.', res.status)
  return body
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const t = document.createElement('textarea')
    t.value = text
    t.setAttribute('readonly', '')
    const active = document.activeElement as HTMLElement | null
    ;(document.querySelector('dialog[open]') ?? document.body).append(t)
    t.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      t.remove()
      active?.focus()
    }
  }
}
export function download(name: string, data: unknown) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function message(e: unknown) {
  return e instanceof Problem ? e.message : '연결을 확인한 뒤 다시 시도해 주세요.'
}

export async function signOut() {
  await access({ op: 'logout' })
  try {
    localStorage.setItem('talkio:logout', Date.now().toString())
  } catch {
    /* browser restricted */
  }
  location.replace(location.pathname)
}
