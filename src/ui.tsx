import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
export function Logo() {
  return (
    <div className="logo">
      <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
        <path
          fill="currentColor"
          d="M19 2C9 2 2 9 2 19c0 5.1 2 9.4 5.7 12.5l-1 5c-.3 1.4.7 2.1 2 1.6l6.1-2.7c1.4.4 3.1.6 4.7.6h1C31 36 38 29 38 19S31 2 21 2z"
        />
        <path
          d="M10.5 17v5m6.2-10.5v15m6.4-13v11m6.2-8v5"
          fill="none"
          stroke="white"
          strokeWidth="3.1"
          strokeLinecap="round"
        />
      </svg>
      <strong>
        Talkio <span>AI</span>
      </strong>
      <span className="brand-sub">지원센터</span>
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  locked,
  wide,
}: {
  title: string
  close: () => void
  children: ReactNode
  locked?: boolean
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modaltitle"
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
    >
      <header className="line">
        <h2 id="modaltitle">{title}</h2>
        <button aria-label="닫기" className="icon" onClick={close} disabled={locked}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}
export function Select({
  value,
  set,
  options,
  label,
}: {
  value: string
  set: (s: string) => void
  options: readonly string[]
  label: string
}) {
  return (
    <div className="select">
      <select value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown />
    </div>
  )
}
