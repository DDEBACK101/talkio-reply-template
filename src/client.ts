import { initialBoard } from './publicReplies'
import { logout } from '@netlify/identity'
import { change, empty, snapshot, Problem, type Action, type Snapshot, type State } from './model'
export const demo = import.meta.env.MODE === 'standalone'
// Only a team URL or an Identity callback can enter the authenticated workspace.
export const team =
  !demo &&
  (new URLSearchParams(location.search).has('team') ||
    /(?:#|&)(?:invite_token|recovery_token|access_token|confirmation_token|email_change_token)=/.test(
      location.hash,
    ))
const personalKey = 'talkio:personal-board:v1'

let memory: State | undefined
export const previewLabel = '로컬 미리보기'
export function localState() {
  if (!demo) {
    let raw
    try {
      raw = localStorage.getItem(personalKey)
    } catch {
      if (memory) return memory
    }
    if (raw) {
      try {
        const saved: State = JSON.parse(raw)
        if (!Array.isArray(saved.rows) || !saved.prefs?.local || !Number.isInteger(saved.seq))
          throw Error()
        return saved
      } catch {
        throw new Problem('이 브라우저에 저장된 게시판을 읽지 못했습니다.')
      }
    }
    const defaults = initialBoard()
    defaults.prefs.local = { stars: [0, 2, 6].map((i) => defaults.rows[i].id), history: [] }
    return defaults
  }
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
    if (!demo && action) {
      try {
        localStorage.setItem(personalKey, JSON.stringify(state))
      } catch {
        throw new Problem('브라우저 저장 공간을 확인해 주세요. 이 기기에 저장하지 못했습니다.')
      }
    }
    memory = state
    return snapshot(state, 'local', true, demo ? previewLabel : '이 브라우저의 개인 게시판', added)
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
