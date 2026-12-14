import { logout } from '@netlify/identity'
import { change, empty, snapshot, Problem, type Action, type Snapshot, type State } from './model'
export const demo = import.meta.env.MODE === 'standalone' || import.meta.env.DEV
let memory: State | undefined
export const previewLabel = '로컬 미리보기'
export function localState() {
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
  if (demo) {
    const state = structuredClone(localState())
    const added = action ? change(state, 'local', true, action) : undefined
    memory = state
    return snapshot(state, 'local', true, previewLabel, added)
  }
  const res = await fetch('/.netlify/functions/board', {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(18000),
    ...(action
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action),
        }
      : {}),
  })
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
  await logout()
  location.replace(location.pathname)
}
