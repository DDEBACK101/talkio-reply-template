import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  Copy,
  Database,
  Inbox,
  LogOut,
  Mail,
  MessageSquareText,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Star,
  Sun,
  X,
  AlertCircle,
  MessagesSquare,
} from 'lucide-react'
import { Auth } from './Auth'
import { api, copyText, demo, team, message, signOut } from './client'
import {
  blank,
  categories,
  matches,
  Problem,
  type Draft,
  type Entry,
  type Action,
  type Snapshot,
} from './model'
import { Logo, Modal, Select } from './ui'
import { Editor, Transfer } from './Editor'
import { Detail } from './Detail'
import './App.css'

const tabs = ['전체 문의', '즐겨찾기', '최근 사용']
const pageSize = 10
const readTheme = () => {
  try {
    return localStorage.getItem('talkio:theme') === 'dark'
  } catch {
    return false
  }
}
export default function App() {
  const [state, set] = useState<Snapshot | null>(null)
  const [expired, expire] = useState(false)
  const [dark, setDark] = useState(readTheme)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('talkio:theme', dark ? 'dark' : 'light')
    } catch {
      /* session only */
    }
  }, [dark])
  if (!state) return <Auth ready={set} expired={expired} />
  return (
    <Board
      initial={state}
      dark={dark}
      toggle={() => setDark(!dark)}
      expire={() => {
        expire(true)
        set(null)
      }}
    />
  )
}
function Board({
  initial,
  dark,
  toggle,
  expire,
}: {
  initial: Snapshot
  dark: boolean
  toggle: () => void
  expire: () => void
}) {
  const [data, setData] = useState(initial)
  const [query, setQuery] = useState('')
  const [tab, selectTab] = useState(0)
  const [filter, setFilter] = useState('전체 분류')
  const [type, setType] = useState('답변 유형')
  const [order, setOrder] = useState('최신순')
  const [page, setPage] = useState(1)
  const [open, expand] = useState('')
  const [edit, setEdit] = useState<Draft | Entry | null>(null)
  const [remove, askDelete] = useState<Entry | null>(null)
  const [transfer, manage] = useState(false)
  const [profile, setProfile] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, notify] = useState({ text: '', error: false })
  const [lastCopied, copied] = useState('')
  const [fallback, manual] = useState('')
  const [offline, warn] = useState(false)
  const [delErr, setDelErr] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const activeReply = useRef<((kind: Entry['preferred']) => string) | null>(null)
  const timer = useRef<number>(0)
  const inFlight = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  function toast(text: string, error = false, id = '') {
    notify({ text, error })
    copied(id)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => {
        notify({ text: '', error: false })
        copied('')
      },
      error ? 5000 : 2200,
    )
  }
  const sync = useCallback(
    (action?: Action) => {
      inFlight.current++
      const task = queue.current.then(async () => {
        try {
          const next = await api(action)
          if (next.label !== initial.label) {
            expire()
            throw new Problem('로그인 계정이 변경되었습니다.')
          }
          setData(next)
          warn(false)
          return next
        } catch (e) {
          if (e instanceof Problem && [401, 403].includes(e.status)) expire()
          else if (!(e instanceof Problem) || e.status >= 500 || e.status === 409) warn(true)
          throw new Problem(message(e))
        } finally {
          inFlight.current--
        }
      })
      queue.current = task.catch(() => {})
      return task
    },
    [initial.label, expire],
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !(e.target as HTMLElement).matches('input,textarea,select')
      ) {
        e.preventDefault()
        search.current?.focus()
      }
      if (e.key === 'Escape') {
        if (query) setQuery('')
        else expand('')
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [query])
  useEffect(() => {
    if (!team) return
    function refresh() {
      if (!document.hidden && !inFlight.current) void sync().catch(() => {})
    }
    const tick = setInterval(refresh, 90000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(tick)
      window.removeEventListener('focus', refresh)
    }
  }, [sync])
  useEffect(() => () => clearTimeout(timer.current), [])
  function reset() {
    setQuery('')
    setFilter('전체 분류')
    setType('답변 유형')
    setOrder('최신순')
    setPage(1)
    expand('')
    selectTab(0)
  }
  function changeTab(t: number) {
    reset()
    selectTab(t)
  }
  function filterChange(fn: (s: string) => void) {
    return (v: string) => {
      fn(v)
      setPage(1)
      expand('')
    }
  }
  async function save(a: Action) {
    const next = await sync(a)
    if (a.kind === 'import' || a.kind === 'create') reset()
    setEdit(null)
    manage(false)
    askDelete(null)
    toast(
      a.kind === 'import'
        ? next.added + '건을 추가했습니다.'
        : a.kind === 'delete'
          ? '문의를 삭제했습니다.'
          : a.kind === 'edit'
            ? '원본을 수정했습니다.'
            : '문의를 등록했습니다.',
    )
  }
  async function copy(text: string, row?: Entry) {
    if (!(await copyText(text))) {
      manual(text)
      return
    }
    toast(row ? '답변 본문을 복사했습니다.' : '메일 제목을 복사했습니다.', false, row?.id)
    if (row)
      try {
        await sync({ kind: 'copy', id: row.id })
      } catch {
        toast('복사는 완료했지만 사용 기록을 저장하지 못했습니다.', true)
      }
  }
  const counts = [data.rows.length, data.stars.length, data.history.length]
  const rows = data.rows.filter(
    (r) =>
      (tab === 0 || (tab === 1 ? data.stars : data.history).includes(r.id)) &&
      (filter === '전체 분류' || filter === r.category) &&
      (type === '답변 유형' || (type === '문자' ? r.sms : r.mail)) &&
      matches(r, query),
  )
  rows.sort((a, b) =>
    tab === 2
      ? data.history.indexOf(a.id) - data.history.indexOf(b.id)
      : (order === '복사 많은순'
          ? b.copies - a.copies
          : order === '제목순'
            ? a.title.localeCompare(b.title, 'ko')
            : order === '수정순'
              ? b.updated.localeCompare(a.updated)
              : 0) || b.no - a.no,
  )
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const p = Math.min(page, pages)
  const start = Math.max(1, Math.min(p - 2, pages - 4))
  const windowRows = rows.slice((p - 1) * pageSize, p * pageSize)
  function goto(n: number) {
    setPage(n)
    expand('')
    window.scrollTo({ top: 0 })
  }
  const filtered = !!(query || filter !== '전체 분류' || type !== '답변 유형')
  return (
    <>
      <header className="bar">
        <div className="shell line split">
          <Logo />
          <div className="line account">
            {demo && (
              <button className="demo" onClick={() => setProfile(true)}>
                미리보기
              </button>
            )}
            <button
              aria-label={dark ? '라이트 모드' : '다크 모드'}
              className="icon"
              onClick={toggle}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <span className="divider" />
            {!team && !demo && (
              <a className="staff" href="?team">
                직원 로그인
              </a>
            )}
            <button className="user" aria-label="내 계정" onClick={() => setProfile(true)}>
              <span className="avatar">AI</span>
              <span>{team || demo ? 'AI사업팀' : '이 기기'}</span>
              <ChevronDown />
            </button>
          </div>
        </div>
      </header>
      <main className="shell workspace">
        <div className="line split heading">
          <h1>문의·답변 게시판</h1>
          <div className="line actions">
            {data.admin && (
              <button className="btn" onClick={() => manage(true)} aria-label="데이터 관리">
                <Database />
                <span>데이터 관리</span>
              </button>
            )}
            <button className="btn main" onClick={() => setEdit({ ...blank })}>
              <Plus />
              문의 등록
            </button>
          </div>
        </div>
        {!team && !demo && (
          <p className="local-info">
            등록·수정한 내용은 이 브라우저에만 저장됩니다. 팀 공유는 직원 로그인 후 이용해 주세요.
          </p>
        )}
        {offline && (
          <div className="notice line">
            <AlertCircle />
            최신 목록을 확인해 주세요.
            <button
              className="textbtn"
              onClick={() => void sync().catch((e) => toast(message(e), true))}
            >
              새로고침
            </button>
          </div>
        )}
        <div className="tabs">
          {tabs.map((title, i) => {
            const Icon = [MessagesSquare, Star, Clock3][i]
            return (
              <button key={title} aria-pressed={tab === i} onClick={() => changeTab(i)}>
                <Icon />
                {title}
                <span>{counts[i]}</span>
              </button>
            )
          })}
        </div>
        <section className="panel board" aria-label="문의 목록">
          <div className="toolbar line split">
            <div className="search">
              <Search />
              <input
                aria-label="통합 검색"
                ref={search}
                value={query}
                onChange={(e) => filterChange(setQuery)(e.target.value)}
                placeholder="문의 제목, 내용, 답변 검색"
              />
              {query ? (
                <button
                  className="icon"
                  aria-label="검색어 지우기"
                  onClick={() => {
                    filterChange(setQuery)('')
                    search.current?.focus()
                  }}
                >
                  <X />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="line filters">
              <Select
                label="분류 선택"
                options={['전체 분류', ...categories]}
                value={filter}
                set={filterChange(setFilter)}
              />
              <Select
                label="답변 유형"
                options={['답변 유형', '메일', '문자']}
                value={type}
                set={filterChange(setType)}
              />
              {tab !== 2 && (
                <Select
                  label="정렬"
                  options={['최신순', '수정순', '복사 많은순', '제목순']}
                  value={order}
                  set={filterChange(setOrder)}
                />
              )}
              {!demo && (
                <button
                  className="icon"
                  aria-label="목록 새로고침"
                  onClick={() =>
                    void sync()
                      .then(() => toast('최신 목록입니다.'))
                      .catch((e) => toast(message(e), true))
                  }
                >
                  <RefreshCw />
                </button>
              )}
            </div>
          </div>
          {filtered && (
            <div className="line results">
              검색 결과 {rows.length}건
              <button className="textbtn" onClick={() => changeTab(tab)}>
                필터 초기화
                <X />
              </button>
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th className="starcol" aria-label="즐겨찾기">
                  <Star />
                </th>
                <th className="num">번호</th>
                <th className="category">분류</th>
                <th className="title">문의 제목</th>
                <th className="channels">답변 유형</th>
                <th className="copycell">답변 복사</th>
                <th className="arrow" aria-label="상세 보기" />
              </tr>
            </thead>
            <tbody>
              {windowRows.map((r) => {
                const active = open === r.id,
                  starred = data.stars.includes(r.id),
                  done = lastCopied === r.id
                const show = () => expand(active ? '' : r.id)
                const channel = type === '문자' ? 'sms' : type === '메일' ? 'mail' : r.preferred
                return (
                  <Fragment key={r.id}>
                    <tr className={'entry' + (active ? ' active' : '')} onClick={show}>
                      <td className="starcol">
                        <button
                          className={'icon star' + (starred ? ' marked' : '')}
                          aria-label={r.title + ' 즐겨찾기'}
                          aria-pressed={starred}
                          onClick={(e) => {
                            e.stopPropagation()
                            void sync({ kind: 'star', id: r.id, value: !starred }).catch((e) =>
                              toast(message(e), true),
                            )
                          }}
                        >
                          <Star />
                        </button>
                      </td>
                      <td className="num">{r.no}</td>
                      <td className="category">
                        <span className={'badge c' + categories.indexOf(r.category)}>
                          {r.category}
                        </span>
                      </td>
                      <td className="title">
                        <button
                          aria-expanded={active}
                          onClick={(e) => {
                            e.stopPropagation()
                            show()
                          }}
                        >
                          {r.title}
                        </button>
                      </td>
                      <td className="channels">
                        <div>
                          {r.mail && (
                            <span>
                              <Mail />
                              메일
                            </span>
                          )}
                          {r.sms && (
                            <span>
                              <MessageSquareText />
                              문자
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="copycell">
                        <button
                          className={'btn quick' + (done ? ' done' : '')}
                          title={(channel === 'mail' ? '메일' : '문자') + ' 본문 복사'}
                          aria-label={
                            r.title + ' ' + (channel === 'mail' ? '메일' : '문자') + ' 복사'
                          }
                          onClick={(e) => {
                            e.stopPropagation()
                            const outgoing =
                              active && activeReply.current
                                ? activeReply.current(channel)
                                : r[channel]
                            if (!outgoing.trim()) toast('복사할 내용을 입력해 주세요.', true)
                            else void copy(outgoing, r)
                          }}
                        >
                          {done ? <Check /> : <Copy />}
                          <span>
                            {done ? '복사 완료' : channel === 'sms' ? '문자 복사' : '메일 복사'}
                          </span>
                        </button>
                      </td>
                      <td className="arrow">
                        <ChevronDown />
                      </td>
                    </tr>
                    {active && (
                      <tr>
                        <td colSpan={7} className="detailcell">
                          <Detail
                            currentReply={activeReply}
                            key={r.id + r.rev}
                            row={{ ...r, preferred: channel }}
                            copy={copy}
                            edit={() => setEdit(r)}
                            remove={
                              data.admin
                                ? () => {
                                    askDelete(r)
                                    setDelErr('')
                                  }
                                : undefined
                            }
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          {!rows.length && (
            <div className="empty">
              <Inbox />
              <h3>
                {filtered
                  ? '일치하는 문의가 없습니다.'
                  : tab === 1
                    ? '즐겨찾기한 문의가 없습니다.'
                    : tab === 2
                      ? '아직 복사한 답변이 없습니다.'
                      : '첫 번째 문의를 등록해 보세요.'}
              </h3>
              <button
                className="textbtn"
                onClick={() => {
                  if (filtered) changeTab(tab)
                  else if (tab) reset()
                  else if (data.admin) manage(true)
                  else setEdit({ ...blank })
                }}
              >
                {filtered
                  ? '검색 조건 초기화'
                  : tab
                    ? '전체 문의 보기'
                    : data.admin
                      ? '파일 가져오기'
                      : '문의 등록'}
              </button>
            </div>
          )}
          <div className="pagination">
            <span>
              총 <b>{rows.length}</b>건
            </span>
            <div className="line">
              <button
                className="icon"
                aria-label="이전 페이지"
                disabled={p <= 1}
                onClick={() => goto(p - 1)}
              >
                <ChevronLeft />
              </button>
              {Array.from({ length: Math.min(5, pages) }, (_, i) => start + i).map((n) => (
                <button
                  key={n}
                  className="icon"
                  aria-current={p === n ? 'page' : undefined}
                  onClick={() => goto(n)}
                >
                  {n}
                </button>
              ))}
              <button
                className="icon"
                aria-label="다음 페이지"
                disabled={p >= pages}
                onClick={() => goto(p + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <span>페이지당 {pageSize}건</span>
          </div>
        </section>
        {demo && (
          <p className="demohint">
            로컬 미리보기 · 변경 사항은 새로고침 시 초기화됩니다. 보관하려면 데이터 관리에서
            내보내세요.
          </p>
        )}
      </main>
      {notice.text && (
        <div role="status" className={'toast line' + (notice.error ? ' error' : '')}>
          {notice.error ? <AlertCircle /> : <Check />}
          {notice.text}
        </div>
      )}
      {edit && <Editor initial={edit} close={() => setEdit(null)} save={save} />}
      {transfer && (
        <Transfer
          data={data}
          close={() => manage(false)}
          edit={(d) => {
            manage(false)
            setEdit(d)
          }}
          save={save}
        />
      )}
      {remove && (
        <Modal title="문의 삭제" close={() => askDelete(null)} locked={busy}>
          <div className="formbody">
            <h3>{remove.title}</h3>
            <p>
              {team
                ? '이 문의와 답변을 삭제하면 팀 전체의 게시판에서 사라집니다. 삭제할까요?'
                : '이 브라우저의 목록에서 문의와 답변을 삭제할까요?'}
            </p>
          </div>
          {delErr && <p role="alert">{delErr}</p>}
          <footer>
            <button className="btn" disabled={busy} onClick={() => askDelete(null)}>
              취소
            </button>
            <button
              className="btn red"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await save({ kind: 'delete', id: remove.id, rev: remove.rev })
                } catch (e) {
                  setDelErr(message(e))
                } finally {
                  setBusy(false)
                }
              }}
            >
              삭제
            </button>
          </footer>
        </Modal>
      )}
      {profile && (
        <Modal title={demo ? '로컬 미리보기' : '내 계정'} close={() => setProfile(false)}>
          <div className="formbody">
            <h3>{data.label}</h3>
            <p>
              {demo
                ? '예시 데이터로 기능을 확인하는 화면입니다. 실제 팀 저장소에 연결되지 않으며 새로고침 시 변경 사항이 사라집니다.'
                : !team
                  ? '기본 답변은 누구나 열람할 수 있습니다. 등록·수정 및 삭제는 현재 브라우저에만 적용되며, 직원용 팀 게시판과는 분리됩니다. 공용 PC에서는 개인 정보를 입력하지 마세요.'
                  : data.admin
                    ? '관리자 · 문의 등록, 수정, 삭제, 일괄 가져오기 및 내보내기'
                    : '팀원 · 문의 등록 및 수정'}
            </p>
            <p className="muted">
              즐겨찾기와 최근 사용은 개인별로 관리합니다. 목록에서 복사를 누르면 기본 답변의 본문만
              복사합니다. 유형을 선택하면 해당 유형을 우선합니다.
            </p>
            {!team && !demo && (
              <a className="staff" href="?team">
                직원 로그인
              </a>
            )}
            {team && (
              <button
                className="btn"
                onClick={() =>
                  void signOut().catch(() => {
                    setProfile(false)
                    toast('로그아웃하지 못했습니다. 다시 시도해 주세요.', true)
                  })
                }
              >
                <LogOut />
                로그아웃
              </button>
            )}
          </div>
        </Modal>
      )}
      {fallback && (
        <Modal title="직접 복사" close={() => manual('')}>
          <div className="formbody">
            <p>이 화면에서 자동 복사를 사용할 수 없습니다. 아래 내용을 선택해 복사해 주세요.</p>
            <textarea
              rows={12}
              readOnly
              aria-label="복사할 내용"
              onFocus={(e) => e.target.select()}
              autoFocus
              value={fallback}
            />
          </div>
        </Modal>
      )}
    </>
  )
}
