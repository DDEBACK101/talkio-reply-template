import { useImperativeHandle, useState, type Ref } from 'react'
import { Copy, Mail, MessageSquareText, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import type { Entry } from './model'

export function Detail({
  row,
  currentReply,
  copy,
  edit,
  remove,
}: {
  row: Entry
  currentReply: Ref<(kind: Entry['preferred']) => string>
  copy: (text: string, record?: Entry) => void
  edit: () => void
  remove?: () => void
}) {
  const [channel, set] = useState(row.preferred)
  const [temp, change] = useState<{ mail?: string; sms?: string }>({})
  const value = temp[channel] ?? row[channel]
  useImperativeHandle(currentReply, () => (kind: Entry['preferred']) => temp[kind] ?? row[kind])
  const editing = temp[channel] !== undefined
  const tags = row.tags
    .split(/[,，]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return (
    <div className="detail">
      <div className="question">
        <div className="line split">
          <h3>문의 내용</h3>
          <div className="line">
            <button className="textbtn" onClick={edit}>
              <Pencil />
              원본 수정
            </button>
            {remove && (
              <button className="textbtn danger" onClick={remove}>
                <Trash2 />
                삭제
              </button>
            )}
          </div>
        </div>
        <p className="pre">{row.question}</p>
        {tags.length > 0 && (
          <div className="tags">
            {tags.map((s, i) => (
              <span key={i}>#{s}</span>
            ))}
          </div>
        )}
        <div className="muted meta">
          수정일 {new Date(row.updated).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })} ·
          복사 {row.copies}회
        </div>
      </div>
      <div className="answer">
        <div className="line split">
          <div className="seg">
            {row.mail && (
              <button aria-pressed={channel === 'mail'} onClick={() => set('mail')}>
                <Mail />
                메일
              </button>
            )}
            {row.sms && (
              <button aria-pressed={channel === 'sms'} onClick={() => set('sms')}>
                <MessageSquareText />
                문자
              </button>
            )}
          </div>
          <button
            className="textbtn"
            onClick={() => change({ ...temp, [channel]: editing ? undefined : row[channel] })}
          >
            {editing ? (
              <>
                <RotateCcw />
                원문으로
              </>
            ) : (
              <>
                <Pencil />
                임시 수정
              </>
            )}
          </button>
        </div>
        {channel === 'mail' && row.subject && (
          <div className="subject">
            <strong>제목</strong>
            <span>{row.subject}</span>
            <button
              className="icon"
              aria-label="메일 제목 복사"
              title="메일 제목 복사"
              onClick={() => copy(row.subject)}
            >
              <Copy />
            </button>
          </div>
        )}
        {editing ? (
          <>
            <p className="muted">수정한 내용은 복사에만 사용하며, 글을 닫으면 사라집니다.</p>
            <textarea
              autoFocus
              aria-label="임시 답변"
              rows={10}
              value={value}
              onChange={(e) => change({ ...temp, [channel]: e.target.value })}
            />
          </>
        ) : (
          <p className="pre">{value}</p>
        )}
        <div className="line split">
          <span className="muted">{value.length.toLocaleString()}자</span>
          <button className="btn main" disabled={!value.trim()} onClick={() => copy(value, row)}>
            <Copy />
            {editing ? '수정한 답변 복사' : '본문 복사'}
          </button>
        </div>
      </div>
    </div>
  )
}
