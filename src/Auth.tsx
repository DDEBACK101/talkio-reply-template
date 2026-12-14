import { useCallback, useEffect, useState } from 'react'
import {
  acceptInvite,
  getUser,
  handleAuthCallback,
  login,
  updateUser,
  requestPasswordRecovery,
} from '@netlify/identity'
import { LogIn, ShieldCheck } from 'lucide-react'
import { api, team, message, signOut } from './client'
import { Problem, type Snapshot } from './model'
import { Logo } from './ui'

type Mode = 'loading' | 'login' | 'invite' | 'recovery' | 'request' | 'denied' | 'offline'
let callback: ReturnType<typeof handleAuthCallback> | undefined

export function Auth({ ready, expired }: { ready: (s: Snapshot) => void; expired: boolean }) {
  const [mode, setMode] = useState<Mode>('loading')
  const [token, setToken] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const connect = useCallback(async () => {
    try {
      const state = await api()
      if (team && !new URLSearchParams(location.search).has('team'))
        history.replaceState(null, '', '?team')
      ready(state)
    } catch (e) {
      setMsg(message(e))
      setMode(
        e instanceof Problem && e.status === 403
          ? 'denied'
          : e instanceof Problem && e.status === 401
            ? 'login'
            : 'offline',
      )
    }
  }, [ready])
  useEffect(() => {
    let live = true
    async function init() {
      if (!team) {
        await connect()
        return
      }
      if (expired) {
        setMsg('세션이 만료되었거나 접근 권한이 변경되었습니다.')
        setMode('login')
        return
      }
      try {
        const auth = await (callback ??= handleAuthCallback())
        if (!live) return
        if (auth?.type === 'invite' && auth.token) {
          setToken(auth.token)
          setMode('invite')
          return
        }
        if (auth?.type === 'recovery') {
          setMode('recovery')
          return
        }
        const user = await getUser()
        if (!live) return
        if (user) await connect()
        else setMode('login')
      } catch {
        setMode('login')
        setMsg('인증 링크가 만료되었거나 로그인 설정이 완료되지 않았습니다.')
      }
    }
    void init()
    return () => {
      live = false
    }
  }, [expired, connect])
  const setPassword = mode === 'invite' || mode === 'recovery'
  const heading = {
    loading: '게시판을 여는 중',
    login: '직원 로그인',
    invite: '초대 수락',
    recovery: '새 비밀번호 설정',
    request: '비밀번호 재설정',
    denied: '권한 확인 필요',
    offline: '팀 저장소 연결 실패',
  }[mode]
  return (
    <main className="auth">
      <section className="panel">
        <Logo />
        <h1>{heading}</h1>
        {mode === 'loading' ? (
          <p>잠시만 기다려 주세요.</p>
        ) : (
          <>
            {mode === 'denied' || mode === 'offline' ? (
              <div className="line">
                <button
                  className="btn"
                  onClick={() => void signOut().catch(() => setMsg('로그아웃에 실패했습니다.'))}
                >
                  로그아웃
                </button>
                <button className="btn main" onClick={connect}>
                  다시 연결
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const data = new FormData(e.currentTarget)
                  const email = String(data.get('email') || '').trim(),
                    password = String(data.get('password') || '')
                  setBusy(true)
                  setMsg('')
                  try {
                    if (mode === 'request') {
                      await requestPasswordRecovery(email)
                      setMsg('등록된 계정이라면 받은 편지함에서 재설정 링크를 확인해 주세요.')
                      setMode('login')
                      return
                    }
                    if (mode === 'invite') await acceptInvite(token, password)
                    else if (mode === 'recovery') await updateUser({ password })
                    else await login(email, password)
                    await connect()
                  } catch (e) {
                    setMsg(
                      (e as { status?: number }).status === 429
                        ? '요청이 많습니다. 15분 후 다시 시도해 주세요.'
                        : setPassword
                          ? '인증 링크와 비밀번호를 확인해 주세요.'
                          : '계정 정보와 직원 인증 설정을 확인해 주세요.',
                    )
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {!setPassword && (
                  <label>
                    회사 이메일
                    <input type="email" name="email" autoComplete="username" required />
                  </label>
                )}
                {mode !== 'request' && (
                  <label>
                    {setPassword ? '새 비밀번호 (12자 이상)' : '비밀번호'}
                    <input
                      name="password"
                      type="password"
                      minLength={setPassword ? 12 : 1}
                      autoComplete={setPassword ? 'new-password' : 'current-password'}
                      required
                    />
                  </label>
                )}
                <button className="btn main" disabled={busy}>
                  <LogIn />
                  {busy
                    ? '확인 중…'
                    : mode === 'request'
                      ? '재설정 메일 받기'
                      : setPassword
                        ? '비밀번호 저장'
                        : '로그인'}
                </button>
                {!setPassword && (
                  <button
                    type="button"
                    className="textbtn"
                    onClick={() => {
                      setMode(mode === 'request' ? 'login' : 'request')
                      setMsg('')
                    }}
                  >
                    {mode === 'request' ? '로그인으로 돌아가기' : '비밀번호를 잊으셨나요?'}
                  </button>
                )}
              </form>
            )}
            {msg && <p role="alert">{msg}</p>}
            {team && (
              <a className="return" href="/">
                기본 답변 게시판으로 돌아가기
              </a>
            )}
            <div className="muted line">
              <ShieldCheck />
              초대받은 지원팀 직원만 이용할 수 있습니다.
            </div>
          </>
        )}
      </section>
    </main>
  )
}
