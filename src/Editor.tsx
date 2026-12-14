import { useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Download,
  FileText,
  FolderInput,
  Mail,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react'
import {
  blank,
  categories,
  limits,
  parseBackup,
  validate,
  type Action,
  type Draft,
  type Entry,
  type Snapshot,
} from './model'
import { demo, team, download, message } from './client'
import { Modal, Select } from './ui'
type Common = { close: () => void; save: (action: Action) => Promise<void> }
export function Editor({ initial, close, save }: { initial: Draft | Entry } & Common) {
  const [d, set] = useState<Draft>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [which, setWhich] = useState(d.preferred)
  function bind(key: keyof typeof limits) {
    return {
      value: d[key],
      maxLength: limits[key],
      onChange: (e: { target: { value: string } }) => set({ ...d, [key]: e.target.value }),
    }
  }
  const editing = 'id' in initial
  const cancel = () => {
    if (
      JSON.stringify(initial) === JSON.stringify(d) ||
      confirm('작성한 내용을 저장하지 않고 닫을까요?')
    )
      close()
  }
  return (
    <Modal title={editing ? '문의·답변 수정' : '새 문의 등록'} close={cancel} locked={busy} wide>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            const draft = validate(d)
            setBusy(true)
            setError('')
            await save(
              editing
                ? { kind: 'edit', draft, id: initial.id, rev: initial.rev }
                : { kind: 'create', draft },
            )
          } catch (e) {
            setError((e as Error).message)
            setBusy(false)
          }
        }}
      >
        <div className="formbody">
          <p className="notice">
            <ShieldCheck />
            {demo
              ? '미리보기용입니다. 새로고침하면 변경 사항이 초기화됩니다.'
              : team
                ? '팀 전체에 공유됩니다. 이름, 연락처, 계정 정보는 지우고 저장해 주세요.'
                : '이 브라우저에만 저장됩니다. 이름, 연락처, 계정 정보는 입력하지 마세요.'}
          </p>
          <div className="fields">
            <label>
              분류
              <Select
                value={d.category}
                options={categories}
                set={(s) => set({ ...d, category: s as Draft['category'] })}
                label="문의 분류"
              />
            </label>
            <label>
              문의 제목
              <input {...bind('title')} required placeholder="목록에서 바로 찾을 수 있는 제목" />
            </label>
          </div>
          <label>
            문의 내용
            <textarea
              rows={3}
              {...bind('question')}
              placeholder="개인정보를 제외한 고객의 문의 내용"
              required
            />
          </label>
          <label>
            검색 키워드 <small>선택</small>
            <input {...bind('tags')} placeholder="쉼표로 구분" />
          </label>
          <div className="line split">
            <div className="seg">
              <button
                type="button"
                aria-pressed={which === 'mail'}
                onClick={() => setWhich('mail')}
              >
                <Mail />
                메일{d.mail.trim() && <Check />}
              </button>
              <button type="button" aria-pressed={which === 'sms'} onClick={() => setWhich('sms')}>
                <MessageSquareText />
                문자{d.sms.trim() && <Check />}
              </button>
            </div>
            {d.sms.trim() && d.mail.trim() && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={d.preferred === which}
                  onChange={(e) =>
                    set({
                      ...d,
                      preferred: e.target.checked ? which : which === 'sms' ? 'mail' : 'sms',
                    })
                  }
                />
                기본 복사로 설정
              </label>
            )}
          </div>
          {which === 'mail' && (
            <label>
              메일 제목 <small>선택</small>
              <input {...bind('subject')} />
            </label>
          )}
          <label>
            {which === 'sms' ? '문자' : '메일'} 답변
            <textarea
              rows={7}
              {...bind(which)}
              placeholder="인사말부터 끝인사까지 그대로 복사할 수 있게 작성해 주세요."
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="btn" disabled={busy} onClick={cancel}>
            취소
          </button>
          <button className="btn main" disabled={busy}>
            {editing ? '수정 저장' : '등록하기'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function Transfer({
  data,
  save,
  close,
  edit,
}: { data: Snapshot; edit: (d: Draft) => void } & Common) {
  const ref = useRef<HTMLInputElement>(null)
  const [err, show] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState(false)
  const [selected, choose] = useState<boolean[]>([])
  const [fromLocal, sourceLocal] = useState(false)
  const local = useRef<string | null>(null)
  const available = useState(() => {
    if (!team) return false
    try {
      local.current = localStorage.getItem('talkio:personal-board:v1')
    } catch {
      return false
    }
    return !!local.current
  })[0]
  function preview(rows: Draft[], personal = false) {
    if (!rows.length) throw Error('가져올 항목이 없습니다.')
    sourceLocal(personal)
    choose(rows.map(() => !personal))
    setDrafts(rows)
    show('')
  }
  return (
    <Modal title="데이터 관리" close={close} locked={busy}>
      <div className="formbody">
        {drafts.length ? (
          <>
            <p className="notice">
              <ShieldCheck />
              {fromLocal
                ? '팀에 공유할 글만 선택해 주세요. 선택한 글은 새 문의로 등록되며 이 기기의 원본은 유지됩니다.'
                : '개인정보가 없는지 확인해 주세요. 기존 글은 유지하고 똑같은 글은 건너뜁니다.'}
            </p>
            <h3>
              가져올 문의 {selected.filter(Boolean).length}건 / {drafts.length}건
            </h3>
            <div className="review">
              {drafts.map((d, i) => (
                <div key={i}>
                  <label className="local-import">
                    <input
                      type="checkbox"
                      checked={selected[i]}
                      onChange={() => choose(selected.map((v, n) => (n === i ? !v : v)))}
                    />
                    {d.title}
                  </label>
                  <details>
                    <summary>문의와 답변 확인</summary>
                    <p>
                      {[d.question, d.subject, d.mail, d.sms, d.tags].filter(Boolean).join('\n\n')}
                    </p>
                  </details>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="notice">
              <ShieldCheck />
              {demo
                ? '이 창에서만 변경 사항이 유지됩니다. 필요한 내용은 JSON 파일로 저장해 주세요.'
                : team
                  ? '백업에는 모든 문의와 답변이 포함됩니다. 팀 내부에만 보관해 주세요.'
                  : '이 브라우저의 문의와 답변을 가져오거나 백업합니다. 팀 게시판에는 반영되지 않습니다.'}
            </p>
            <input
              ref={ref}
              type="file"
              hidden
              accept=".json,.txt"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                try {
                  if (file.size > 3900000) throw Error('3.9MB 이하 파일을 선택해 주세요.')
                  const text = (await file.text()).replace(/^\uFEFF/, '').trim()
                  if (/\.txt$/i.test(file.name)) {
                    if (text.length > limits.mail)
                      throw Error('TXT 본문은 12,000자 이내로 줄여 주세요.')
                    const sms = file.name.includes('문자') && text.length <= limits.sms
                    edit({
                      ...blank,
                      title: file.name.replace(/\.txt$/i, '').slice(0, limits.title),
                      preferred: sms ? 'sms' : 'mail',
                      [sms ? 'sms' : 'mail']: text,
                    })
                  } else preview(parseBackup(JSON.parse(text)))
                } catch (e) {
                  show(
                    e instanceof SyntaxError
                      ? 'JSON 파일의 형식을 확인해 주세요.'
                      : (e as Error).message,
                  )
                }
              }}
            />
            {available && (
              <button
                className="transfer"
                onClick={() => {
                  try {
                    const before = JSON.parse(local.current || '{}')
                    const prior = (before.rows as Entry[]).filter(
                      (r) => !r.id.startsWith('faq-') || r.rev > 1,
                    )
                    const known = new Set(data.rows.map((r) => JSON.stringify(validate(r))))
                    const rows = prior.map(validate).filter((r) => !known.has(JSON.stringify(r)))
                    if (!rows.length) throw new Error('새로 가져올 개인 문의가 없습니다.')
                    preview(rows, true)
                  } catch (e) {
                    show(e instanceof Error ? e.message : '이전 게시판을 읽지 못했습니다.')
                  }
                }}
              >
                <FileText />
                <span>
                  이 기기의 이전 문의 가져오기
                  <small>개인 게시판에서 추가하거나 수정한 글 직접 선택</small>
                </span>
                <ChevronRight />
              </button>
            )}
            <button className="transfer" onClick={() => ref.current?.click()}>
              <FolderInput />
              <span>
                파일 가져오기<small>TXT 답변 한 건 또는 게시판 JSON 파일</small>
              </span>
              <ChevronRight />
            </button>
            <button
              className="transfer"
              disabled={!data.rows.length}
              onClick={() => {
                try {
                  download('Talkio_답변_' + new Date().toISOString().slice(0, 10) + '.json', {
                    format: 'talkio-board/1',
                    rows: data.rows.map(validate),
                  })
                  close()
                } catch (e) {
                  show(message(e))
                }
              }}
            >
              <Download />
              <span>
                문의·답변 내보내기
                <small>전체 {data.rows.length}건을 JSON으로 저장 · 사용 통계 제외</small>
              </span>
              <ChevronRight />
            </button>
            <p className="muted line">
              <FileText />
              TXT는 등록 전에 문의 내용을 추가할 수 있습니다.
            </p>
          </>
        )}
      </div>
      {err && <p role="alert">{err}</p>}
      {drafts.length > 0 && (
        <footer>
          <button className="btn" disabled={busy} onClick={() => setDrafts([])}>
            이전
          </button>
          <button
            className="btn main"
            disabled={busy || !selected.some(Boolean)}
            onClick={async () => {
              setBusy(true)
              try {
                await save({ kind: 'import', drafts: drafts.filter((_, i) => selected[i]) })
              } catch (e) {
                show(message(e))
                setBusy(false)
              }
            }}
          >
            가져오기
          </button>
        </footer>
      )}
    </Modal>
  )
}
