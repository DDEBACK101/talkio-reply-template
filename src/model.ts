export const categories = [
  '이용 문의',
  '로그인·계정',
  '수료·진도',
  '설치·접속',
  '학습 오류',
  '학습 기능',
  '수강 관리',
  '기타',
] as const
export type Category = (typeof categories)[number]
export type Draft = {
  category: Category
  title: string
  question: string
  tags: string
  subject: string
  mail: string
  sms: string
  preferred: 'mail' | 'sms'
}
export type Entry = Draft & { id: string; no: number; rev: number; updated: string; copies: number }
export type Preferences = { stars: string[]; history: string[] }
export type State = { rows: Entry[]; seq: number; prefs: Record<string, Preferences> }
export type Snapshot = Preferences & {
  rows: Entry[]
  admin: boolean
  label: string
  added?: number
}
export type Action =
  | { kind: 'create'; draft: Draft }
  | { kind: 'edit'; id: string; rev: number; draft: Draft }
  | { kind: 'delete'; id: string; rev: number }
  | { kind: 'star'; id: string; value: boolean }
  | { kind: 'copy'; id: string }
  | { kind: 'import'; drafts: Draft[] }
export const blank: Draft = {
  category: '이용 문의',
  title: '',
  question: '',
  tags: '',
  subject: '',
  mail: '',
  sms: '',
  preferred: 'mail',
}
export const empty = (): State => ({ seq: 0, rows: [], prefs: {} })
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·\-_]/gu, '')
export function matches(r: Draft, q: string) {
  const target = normalize(
    [r.title, r.category, r.question, r.tags, r.subject, r.mail, r.sms].join('|'),
  )
  return q
    .trim()
    .split(/\s+/)
    .every((word) => target.includes(normalize(word)))
}
export class Problem extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
export const limits = {
  title: 120,
  question: 4000,
  tags: 200,
  subject: 200,
  mail: 12000,
  sms: 6000,
}
function field(input: unknown, limit: number) {
  if (typeof input !== 'string' || input.length > limit)
    throw new Problem('입력 항목 또는 글자 수를 확인해 주세요.')
  return input.replace(/\r\n?/g, '\n').trim()
}
export function validate(input: unknown): Draft {
  if (!input || typeof input !== 'object') throw new Problem('문의 데이터 형식을 확인해 주세요.')
  const d = input as Draft
  if (!categories.includes(d.category)) throw new Problem('분류를 선택해 주세요.')
  const title = field(d.title, limits.title),
    question = field(d.question, limits.question)
  const mail = field(d.mail ?? '', limits.mail),
    sms = field(d.sms ?? '', limits.sms)
  const subject = mail ? field(d.subject ?? '', limits.subject) : '',
    tags = field(d.tags ?? '', limits.tags)
  if (!title || !question) throw new Problem('문의 제목과 내용을 입력해 주세요.')
  if (!mail && !sms) throw new Problem('메일 또는 문자 답변을 하나 이상 작성해 주세요.')
  const preferred = sms && (!mail || d.preferred === 'sms') ? 'sms' : 'mail'
  if (
    /(?:[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|01[016789][ .-]?\d{3,4}[ .-]?\d{4}|\d{6}-[1-4]\d{6}|(?:임시\s*)?비밀번호\s*[:=]\s*\S+)/u.test(
      [title, question, mail, sms, subject, tags].join('\n'),
    )
  )
    throw new Problem('연락처, 이메일 주소, 비밀번호 또는 식별번호를 지운 뒤 저장해 주세요.')
  return { category: d.category, title, question, mail, sms, subject, tags, preferred }
}
export function snapshot(
  state: State,
  uid: string,
  admin: boolean,
  label: string,
  added?: number,
): Snapshot {
  return {
    rows: state.rows,
    admin,
    label,
    added,
    ...(state.prefs[uid] ?? { stars: [], history: [] }),
  }
}
// Apply to a fresh copy from storage. An exception discards the entire change.
export function change(state: State, uid: string, admin: boolean, a: Action) {
  if (!a || typeof a !== 'object') throw new Problem('요청 형식이 올바르지 않습니다.')
  if (!admin && (a.kind === 'delete' || a.kind === 'import'))
    throw new Problem('관리자만 사용할 수 있습니다.', 403)
  const updated = new Date().toISOString()
  const add = (d: Draft) =>
    state.rows.unshift({
      ...d,
      id: crypto.randomUUID(),
      no: ++state.seq,
      rev: 1,
      updated,
      copies: 0,
    })
  if (a.kind === 'create') {
    add(validate(a.draft))
    return 1
  }
  if (a.kind === 'import') {
    if (!Array.isArray(a.drafts) || !a.drafts.length || a.drafts.length > 2000)
      throw new Problem('한 번에 1~2,000건을 가져올 수 있습니다.')
    const key = (d: Draft) => JSON.stringify(validate(d))
    const known = new Set(state.rows.map(key))
    const drafts = a.drafts.map(validate).reverse()
    let count = 0
    for (const d of drafts) {
      if (known.has(key(d))) continue
      known.add(key(d))
      add(d)
      count++
    }
    return count
  }
  const row = state.rows.find((r) => r.id === a.id)
  if (!row) throw new Problem('다른 직원이 이미 삭제한 문의입니다. 목록을 새로고침해 주세요.', 409)
  const pref = (state.prefs[uid] ??= { stars: [], history: [] })
  if (a.kind === 'star' && typeof a.value === 'boolean') {
    pref.stars = pref.stars.filter((id) => id !== a.id)
    if (a.value) pref.stars.push(a.id)
  } else if (a.kind === 'copy') {
    row.copies++
    pref.history = [a.id, ...pref.history.filter((id) => id !== a.id)].slice(0, 50)
  } else if (a.kind === 'edit' || a.kind === 'delete') {
    if (row.rev !== a.rev)
      throw new Problem(
        '다른 직원이 수정했습니다. 작성한 내용을 복사한 후 최신 글을 다시 열어 주세요.',
        409,
      )
    if (a.kind === 'edit') Object.assign(row, validate(a.draft), { rev: row.rev + 1, updated })
    else {
      state.rows = state.rows.filter((r) => r.id !== a.id)
      for (const p of Object.values(state.prefs)) {
        p.stars = p.stars.filter((id) => id !== a.id)
        p.history = p.history.filter((id) => id !== a.id)
      }
    }
  } else throw new Problem('지원하지 않는 요청입니다.')
}
export function parseBackup(input: unknown): Draft[] {
  if (
    !input ||
    typeof input !== 'object' ||
    !('format' in input) ||
    input.format !== 'talkio-board/1' ||
    !('rows' in input) ||
    !Array.isArray(input.rows)
  )
    throw new Problem('문의 게시판 JSON 파일을 선택해 주세요.')
  return input.rows.map((r, i) => {
    try {
      return validate(r)
    } catch (e) {
      throw new Problem(i + 1 + '번째 글 · ' + (e as Error).message)
    }
  })
}
export function legacyTemplates(): Draft[] {
  const list: unknown = JSON.parse(localStorage.getItem('talkio:user-templates') || '[]')
  if (!Array.isArray(list)) throw new Problem('이전 템플릿 형식을 인식하지 못했습니다.')
  const clean = (s: string) =>
    s
      .replaceAll('{learnerName}', '학습자')
      .replaceAll('{details}', '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  return list.map((item) =>
    validate({
      ...blank,
      title: item.title,
      category: categories.includes(item.category) ? item.category : '기타',
      tags: item.category || '',
      question: item.description || item.title,
      mail: clean(item.body),
      subject: clean(item.subject || ''),
    }),
  )
}
