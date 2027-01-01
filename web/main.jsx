import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Users,
  Network,
  History,
  ChartColumn,
  Inbox,
  ShieldCheck,
  BookUser,
  UserRound,
  Files,
  Send,
  Building2,
  Plus,
  LogOut,
  Menu,
  ChevronRight,
  RefreshCw,
} from 'lucide-react'
import { accounts } from '../shared.js'
import { Brand, Notice, who, roles, Modal, Field, AsOf, korean, Empty } from './ui.jsx'
import { Roster, Org, Changes, PersonnelModal } from './people.jsx'
import { Report } from './report.jsx'
import { Admin, Self, Requests, AccessModal } from './access.jsx'
import { Batch } from './batch.jsx'
import './style.css'

async function api(action, payload = {}) {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessionStorage.token },
    body: JSON.stringify(payload),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.message), { status: response.status })
  return result
}
const sections = [
  [
    'hr',
    '인사 업무',
    [
      ['직원 명단', Users, Roster],
      ['조직', Network, Org],
      ['인사 변동', History, Changes],
      ['인원 보고', ChartColumn, Report],
      ['요청 관리', Inbox, Requests],
      ['자료 이전', Files, Batch],
    ],
  ],
  [
    'staff',
    '직원 서비스',
    [
      ['내 정보', UserRound, Self],
      ['주소록', BookUser, Self],
      ['내 요청', Send, Requests],
    ],
  ],
  ['admin', '회사 관리', [['구성원과 권한', ShieldCheck, Admin]]],
]
function App() {
  const [session, setSession] = useState(null),
    [view, setView] = useState(null),
    [day, setDay] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('')
  const [page, setPage] = useState(''),
    [modal, open] = useState(null),
    [nav, setNav] = useState(false)
  const [loading, setLoading] = useState(Boolean(sessionStorage.token))
  const generation = useRef(0),
    locked = useRef(false)
  const company = session?.active
  function clear() {
    generation.current++
    setView(null)
    setSession(null)
    open(null)
    setPage('')
    setSuccess('')
    setNav(false)
  }
  async function run(fn) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await fn()
    } catch (e) {
      if ([401, 403].includes(e.status)) {
        clear()
        if (e.status === 401) sessionStorage.removeItem('token')
        else if (sessionStorage.token) await reload().catch(() => {})
      }
      setError(e.status ? e.message : '처리하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.')
    } finally {
      locked.current = false
      setBusy(false)
      setLoading(false)
    }
  }
  async function reload(date) {
    const seq = ++generation.current
    const s = await api('session')
    const selected = date || s.today
    const result = s.active ? await api('view', { day: selected, company: s.active.id }) : null
    if (seq !== generation.current) return
    if (s.active?.id !== company?.id || String(result?.permissions) !== String(view?.permissions)) {
      setPage('')
      open(null)
    }
    setSession(s)
    setView(result)
    setDay(selected)
  }
  useEffect(() => {
    if (sessionStorage.token) run(() => reload())
  }, [])
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(''), 4000)
    return () => clearTimeout(timer)
  }, [success])
  const login = (account) =>
    run(async () => {
      sessionStorage.token = (await api('login', { account })).token
      await reload()
    })
  function request(action, payload) {
    return api(action, { ...payload, company: company?.id, version: view?.version })
  }
  function save(action, payload, message, date = day) {
    return run(async () => {
      await request(action, payload)
      open(null)
      await reload(date)
      setSuccess(message)
    })
  }
  function transition(action, payload) {
    run(async () => {
      await api(action, payload)
      clear()
      if (action === 'logout') sessionStorage.removeItem('token')
      else await reload()
    })
  }
  if (!session)
    return (
      <div className="welcome">
        <section className="login">
          <Brand />
          <h1>시연 계정 선택</h1>
          <p>가상 회사의 인사 기록을 역할별로 확인하세요.</p>
          <Notice error message={error} />
          {loading ? (
            <Empty>계정을 확인하고 있습니다.</Empty>
          ) : (
            accounts.map(([id, name, desc], i) => (
              <button disabled={busy} key={id} onClick={() => login(id)}>
                <span className={'avatar c' + i}>{name[0]}</span>
                <span>
                  {name}
                  <small>{desc}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))
          )}
          <small>로컬 시연용입니다. 실제 개인정보는 입력하지 마세요.</small>
        </section>
      </div>
    )
  const available = sections.filter(([r]) => view?.permissions.includes(r))
  const links = available.flatMap(([, , items]) => items)
  const [title, , Component] = links.find(([t]) => t === page) || links[0] || ['회사 시작하기']
  const dated = ['직원 명단', '조직'].includes(title)
  const refresh = () =>
    run(async () => {
      open(null)
      await reload(day)
    })
  function navigate(next) {
    setPage(next)
    setNav(false)
    setError('')
    setSuccess('')
    window.scrollTo(0, 0)
  }
  const props = {
    title,
    session,
    view,
    day,
    today: session.today,
    open: (m) => {
      setError('')
      open(m)
    },
    run,
    request,
    save,
    navigate,
    refresh,
    change: (value) => run(() => reload(value)),
    setSuccess,
  }
  const common = {
    ...props,
    modal,
    close: () => {
      open(null)
      setError('')
    },
    error,
    busy,
  }
  const dialog = modal?.type
  return (
    <div
      className="shell"
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault()
      }}
    >
      <header>
        <button className="icon menu" onClick={() => setNav(!nav)} aria-label="메뉴">
          <Menu />
        </button>
        <Brand />
        <div className="company">
          <Building2 size={18} />
          {company ? (
            <select
              aria-label="현재 회사"
              value={company.id}
              onChange={(e) => transition('switch', { company: e.target.value })}
            >
              {session.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            '소속 없음'
          )}
        </div>
        <div className="row account">
          <button className="icon" aria-label="새로고침" title="새로고침" onClick={refresh}>
            <RefreshCw size={17} />
          </button>
          <span className="avatar">{who(session.actor)[0]}</span>
          <strong>{who(session.actor)}</strong>
          <button
            className="icon"
            title="로그아웃"
            aria-label="로그아웃"
            onClick={() => transition('logout')}
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>
      {nav && <button className="shade" aria-label="메뉴 닫기" onClick={() => setNav(false)} />}
      <aside className={nav ? 'shown' : ''}>
        {available.map(([role, label, items]) => (
          <nav key={role} aria-label={label}>
            <small>{label}</small>
            {items.map(([item, Icon]) => (
              <button
                key={item}
                aria-current={item === title ? 'page' : undefined}
                onClick={() => navigate(item)}
              >
                <Icon size={18} />
                {item}
              </button>
            ))}
          </nav>
        ))}
        <div className="asideBottom">
          <button
            onClick={() => {
              setNav(false)
              props.open({ type: 'create' })
            }}
          >
            <Plus size={18} />
            회사 개설
          </button>
          <small>로컬 시연 · 가상 데이터</small>
        </div>
      </aside>
      <main aria-busy={busy}>
        {busy && (
          <div role="status" className="loading">
            처리 중…
          </div>
        )}
        {!modal && <Notice message={error} error />}
        {success && (
          <div className="toast" role="status">
            {success}
          </div>
        )}
        {session.invites.map((i) => (
          <div key={i.id} className="panel row between">
            {i.name} · {i.permissions.map((r) => roles[r]).join(', ')} 초대
            <button onClick={() => transition('accept', i)}>초대 수락</button>
          </div>
        ))}
        <div className="heading row between">
          <div className="row">
            <h1>{title}</h1>
            {dated && day !== session.today && <span className="past">{korean(day)} 기준</span>}
          </div>
          {dated && <AsOf {...props} />}
        </div>
        {Component ? (
          <Component key={company.id + title} {...props} />
        ) : (
          <section className="panel">
            <p>초대를 수락하거나 관리할 회사를 개설하세요.</p>
            <button className="primary" onClick={() => props.open({ type: 'create' })}>
              회사 개설
            </button>
          </section>
        )}
      </main>
      {dialog === 'create' ? (
        <Modal
          {...common}
          title="회사 개설"
          submit="회사 개설"
          onSubmit={(d, f) => transition('create', { ...d, hr: f.hr.checked })}
        >
          <Field label="회사명" name="name" />
          <Field
            label="명단 확인 시작일"
            name="since"
            type="date"
            value={session.today}
            max={session.today}
          />
          <p>이날부터 기록한 명단을 집계합니다. 과거 발령을 입력하려면 해당 기간을 포함하세요.</p>
          <label>
            <input type="checkbox" name="hr" defaultChecked /> 인사 담당자 겸임
          </label>
        </Modal>
      ) : (
        dialog &&
        (['member', 'invite', 'request', 'review'].includes(dialog) ? (
          <AccessModal key={dialog} {...common} />
        ) : (
          <PersonnelModal key={dialog} {...common} />
        ))
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
