import { useEffect, useState } from 'react'
import { KeyRound, LogIn, ShieldCheck, LockKeyhole } from 'lucide-react'
import { api, access, demo, message } from './client'
import { Problem, type Snapshot } from './model'
import { Logo } from './ui'

type Mode = 'loading' | 'login' | 'pending' | 'setup' | 'offline'
export function Auth({ ready, expired }: { ready: (s: Snapshot) => void; expired: boolean }) {
  const [mode, view] = useState<Mode>('loading')
  const [msg, notify] = useState('')
  const [busy, working] = useState(false)
  const [selected, select] = useState(false)
  useEffect(() => {
    let live = true
    async function enter() {
      try {
        const data = await api()
        if (live) ready(data)
      } catch (e) {
        if (!live) return
        if (!demo && e instanceof Problem && e.status === 401) {
          try {
            const info = await access()
            if (!live) return
            view(
              info.configured
                ? 'login'
                : info.canSetup && location.hash === '#setup'
                  ? 'setup'
                  : 'pending',
            )
            if (expired) notify('로그인이 만료되었습니다. 다시 로그인해 주세요.')
            return
          } catch (problem) {
            if (live) {
              notify(message(problem))
              view('offline')
            }
            return
          }
        }
        notify(message(e))
        view('offline')
      }
    }
    void enter()
    return () => {
      live = false
    }
  }, [ready, expired])
  const setup = mode === 'setup'
  const active = mode === 'login' || setup
  return (
    <main className="auth">
      <section className="panel">
        <Logo />
        <div className="login-lead">
          <span className="login-icon">{setup ? <KeyRound /> : <LockKeyhole />}</span>
          <h1>{setup ? '공용 비밀번호 설정' : '문의·답변 게시판'}</h1>
        </div>
        {mode === 'loading' ? (
          <p role="status">게시판을 여는 중입니다.</p>
        ) : (
          <>
            {active ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const fields = new FormData(e.currentTarget)
                  const password = String(fields.get('password') || '')
                  working(true)
                  notify('')
                  try {
                    let activation
                    if (setup) {
                      const file = fields.get('activation')
                      if (!(file instanceof File) || !file.size || file.size > 100)
                        throw new Problem('최초 설정 파일을 확인해 주세요.')
                      if (password.trim().length < 12)
                        throw new Problem('비밀번호를 12자 이상 입력해 주세요.')
                      if (password !== fields.get('confirm'))
                        throw new Problem('입력한 두 비밀번호가 일치하지 않습니다.')
                      activation = (await file.text()).trim()
                    }
                    await access({ op: setup ? 'setup' : 'login', password, activation })
                    history.replaceState(null, '', location.pathname)
                    view('login')
                    const data = await api()
                    ready(data)
                  } catch (e) {
                    notify(message(e))
                  } finally {
                    working(false)
                  }
                }}
              >
                {setup ? (
                  <label className="activation">
                    <span>
                      {selected ? '최초 설정 파일 준비 완료' : '관리자용 최초 설정 파일 선택'}
                    </span>
                    <input
                      type="file"
                      name="activation"
                      aria-label="최초 설정 파일"
                      accept=".key,.txt"
                      required
                      onChange={(e) => select(!!e.target.files?.length)}
                    />
                  </label>
                ) : (
                  <div className="intro">지원팀의 공용 비밀번호로 로그인해 주세요.</div>
                )}
                <label>
                  {setup ? '새 공용 비밀번호' : '공용 비밀번호'}
                  <input
                    type="password"
                    name="password"
                    autoComplete={setup ? 'new-password' : 'current-password'}
                    required
                    minLength={setup ? 12 : 1}
                    maxLength={128}
                    placeholder={setup ? '12자 이상 입력해 주세요' : '비밀번호를 입력해 주세요'}
                  />
                </label>
                {setup && (
                  <label>
                    공용 비밀번호 확인
                    <input
                      type="password"
                      name="confirm"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      placeholder="한 번 더 입력해 주세요"
                    />
                  </label>
                )}
                {msg && <div role="alert">{msg}</div>}
                <button className="btn main" disabled={busy}>
                  <LogIn />
                  {busy ? '확인 중…' : setup ? '설정하고 게시판 열기' : '로그인'}
                </button>
              </form>
            ) : (
              <>
                {mode === 'pending' && (
                  <p>관리자가 공용 비밀번호를 설정한 뒤 로그인할 수 있습니다.</p>
                )}
                {msg && <p role="alert">{msg}</p>}
                <button className="btn retry" onClick={() => location.reload()}>
                  다시 확인
                </button>
              </>
            )}
            <div className="muted line">
              <ShieldCheck />
              {setup
                ? '처음 한 번만 설정합니다. 다른 곳에서 쓰는 비밀번호는 피하세요.'
                : '로그인은 30일간 유지됩니다. 공용 PC에서는 사용 후 로그아웃해 주세요.'}
            </div>
          </>
        )}
      </section>
    </main>
  )
}
