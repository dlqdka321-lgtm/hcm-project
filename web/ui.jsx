import React, { useEffect, useRef } from 'react'
import { X, Layers } from 'lucide-react'
import '@ui5/webcomponents/dist/Assets.js'
import '@ui5/webcomponents/dist/Button.js'
import '@ui5/webcomponents/dist/DatePicker.js'
import '@ui5/webcomponents/dist/MessageStrip.js'
import '@ui5/webcomponents/dist/Table.js'
import '@ui5/webcomponents/dist/TableHeaderCell.js'
import '@ui5/webcomponents/dist/TableHeaderRow.js'
import '@ui5/webcomponents/dist/TableRow.js'
import '@ui5/webcomponents/dist/TableCell.js'
import '@ui5/webcomponents/dist/Tree.js'
import '@ui5/webcomponents/dist/TreeItem.js'
import '@ui5/webcomponents/dist/FileUploader.js'
import { accounts } from '../shared.js'

export const who = (id) => accounts.find((a) => a[0] === id)?.[1]
export const roles = { hr: '인사 담당자', admin: '회사 관리자', staff: '일반 직원' }
export const korean = (day) =>
  new Date(day).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Seoul',
  })
export const time = (iso) =>
  new Date(Date.parse(iso) + 32400000).toISOString().slice(0, 16).replace('T', ' ') + ' 한국 시간'
export const data = (form) => Object.fromEntries(new FormData(form))
export const Brand = () => (
  <div className="brand">
    <span>
      <Layers size={21} strokeWidth={2.4} />
    </span>
    이음 <small>HRIS</small>
  </div>
)
export const Btn = ({ primary, children, onClick, disabled, icon: Icon }) => (
  <ui5-button design={primary ? 'Emphasized' : 'Default'} disabled={disabled} onClick={onClick}>
    <span className="inline">
      {Icon && <Icon size={16} />}
      {children}
    </span>
  </ui5-button>
)
export const Tag = ({ value }) => (
  <span
    className={
      'tag ' +
      (['근무 중', '완료', '수락'].includes(value)
        ? 'good'
        : ['퇴사', '반려', '오류'].includes(value)
          ? 'bad'
          : '')
    }
  >
    <i />
    {value}
  </span>
)
export function Notice({ message, error = false }) {
  return (
    message && (
      <ui5-message-strip
        design={error ? 'Negative' : 'Information'}
        hide-close-button=""
        role={error ? 'alert' : 'status'}
      >
        {message}
      </ui5-message-strip>
    )
  )
}
export const Empty = ({ children }) => <div className="empty">{children}</div>
export function Modal({ title, close, children, error, busy, onSubmit, submit }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    const opener = document.activeElement
    el.showModal()
    return () => {
      el.close()
      opener?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      aria-label={title}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) onSubmit?.(data(e.target), e.target)
        }}
      >
        <div className="row between">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="닫기" disabled={busy} onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
        <Notice message={error} error />
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            {submit ? '취소' : '닫기'}
          </button>
          {submit && (
            <button className="primary" disabled={busy}>
              {busy ? '처리 중…' : submit}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}
export function Field({ label, name, value, options, optional = false, wide = false, ...props }) {
  const attrs = { name, defaultValue: value, required: !optional, ...props }
  return (
    <label className={wide ? 'wide' : ''}>
      {label}
      {!optional && <b className="required"> *</b>}
      {options ? (
        <select {...attrs}>
          {options.map((o) =>
            Array.isArray(o) ? (
              <option key={o[0]} value={o[0]}>
                {o[1]}
              </option>
            ) : (
              <option key={o}>{o}</option>
            ),
          )}
        </select>
      ) : (
        <input {...attrs} />
      )}
    </label>
  )
}
export const choose = (items, placeholder) => [
  ['', placeholder],
  ...items.map((d) => [d.id, d.title || d.name]),
]
export function AsOf({ day, today, change }) {
  return (
    <div className="row asof">
      <span>기준일</span>
      <ui5-date-picker
        accessible-name="기준일"
        format-pattern="yyyy-MM-dd"
        max-date={today}
        value={day}
        onchange={(e) => {
          if (!e.detail) return
          const { valid, value } = e.detail
          if (valid && value && value <= today) change(value)
          else e.target.value = day
        }}
      />
      <button className="link" onClick={() => change(today)}>
        오늘로 돌아가기
      </button>
    </div>
  )
}
export function Table({ headers, rows, title }) {
  if (!rows.length) return <Empty>표시할 내역이 없습니다.</Empty>
  return (
    <ui5-table overflow-mode="Popin" accessible-name={title}>
      <ui5-table-header-row slot="headerRow">
        {headers.map((h, i) => (
          <ui5-table-header-cell
            key={h}
            min-width={i === 0 ? '9rem' : h === '재직 상태' ? '5.7rem' : '7rem'}
            importance={String(20 - i)}
            popin-text={h}
          >
            {h}
          </ui5-table-header-cell>
        ))}
      </ui5-table-header-row>
      {rows.map((row, i) => (
        <ui5-table-row key={i}>
          {row.map((v, j) => (
            <ui5-table-cell key={j}>{v || '—'}</ui5-table-cell>
          ))}
        </ui5-table-row>
      ))}
    </ui5-table>
  )
}
export const Person = ({ p, open }) => (
  <button className="person" onClick={() => open(p)}>
    <span className={'avatar c' + (Number(p.number.slice(-1)) % 5)}>{p.name[0]}</span>
    <span>
      {p.name}
      <small>{p.number}</small>
    </span>
  </button>
)
