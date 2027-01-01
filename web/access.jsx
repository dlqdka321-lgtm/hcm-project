import React, { useState } from 'react'
import { Plus } from 'lucide-react'
import { accounts, columns } from '../shared.js'
import { Field, Modal, Btn, Table, Tag, who, roles, time, Empty } from './ui.jsx'
import { Details, EventFields } from './people.jsx'

export function Admin({ view, open, save }) {
  return (
    <>
      <section className="panel list">
        <div className="toolbar row between">
          <h2>구성원 {view.members.length}명</h2>
          <Btn primary icon={Plus} onClick={() => open({ type: 'invite' })}>
            구성원 초대
          </Btn>
        </div>
        <Table
          title="구성원"
          headers={['계정', '연결 직원', '역할', '접근', '관리']}
          rows={view.members.map((m) => {
            const p = view.candidates.find((p) => p.id === m.person)
            return [
              who(m.account),
              p ? p.name + ' · ' + p.number : '—',
              m.permissions.map((r) => roles[r]).join(', '),
              m.active ? '허용' : '중지',
              <button onClick={() => open({ type: 'member', m })}>권한 변경</button>,
            ]
          })}
        />
      </section>
      <section className="panel list">
        <div className="toolbar">
          <h2>초대 내역</h2>
        </div>
        <Table
          title="초대 내역"
          headers={['대상', '역할', '연결 직원', '상태', '관리']}
          rows={view.invites.map((i) => [
            who(i.account),
            i.permissions.map((r) => roles[r]).join(', '),
            view.candidates.find((p) => p.id === i.person)?.name,
            <Tag value={i.state} />,
            i.state === '대기' && (
              <button onClick={() => save('revoke', { id: i.id }, '초대를 철회했습니다.')}>철회</button>
            ),
          ])}
        />
      </section>
    </>
  )
}
export function Self({ title, view, open }) {
  const [query, set] = useState('')
  if (title === '주소록')
    return (
      <section className="panel list">
        <div className="toolbar">
          <input
            aria-label="직원 이름 검색"
            type="search"
            value={query}
            onChange={(e) => set(e.target.value)}
            placeholder="직원 이름 검색"
          />
        </div>
        <Table
          title={title}
          headers={['이름', '부서', '직무', '업무 연락처']}
          rows={view.directory
            .filter((p) => p.name.includes(query))
            .map((p) => [p.name, p.department, p.job, p.contact])}
        />
      </section>
    )
  return (
    <>
      <section className="panel">
        <div className="row between">
          <h2>
            {view.me.name} · {view.me.number}
          </h2>
          <Btn primary onClick={() => open({ type: 'request' })}>
            수정·증명서 신청
          </Btn>
        </div>
        <Details p={view.me} />
      </section>
      <section className="panel list">
        <div className="toolbar">
          <h2>인사 이력</h2>
        </div>
        <Table
          title="내 인사 이력"
          headers={['적용일', '발령', '변경 전', '변경 후']}
          rows={view.mine.map((e) => [e.day, e.kind, e.before, e.after])}
        />
      </section>
    </>
  )
}

export function Requests({ view, open, title, save }) {
  const mine = title === '내 요청'
  const items = mine ? view.personal : view.requests
  return (
    <section className="panel">
      <div className="row between">
        <h2>신청 내역 · {items.length}건</h2>
        {mine && (
          <Btn primary onClick={() => open({ type: 'request' })}>
            신청하기
          </Btn>
        )}
      </div>
      {!items.length && <Empty>신청한 내역이 없습니다.</Empty>}
      {items
        .slice()
        .reverse()
        .map((r) => (
          <div className="event" key={r.id}>
            <div className="row between">
              <strong>
                {r.name} · {r.number}　{r.label}
              </strong>
              <Tag value={r.state} />
            </div>
            {r.value && (
              <p>
                {r.field !== '발령' && (r.before || '미등록') + ' → '}
                {r.value}
              </p>
            )}
            {r.waiting && <p>다른 인사 담당자의 배정을 기다리고 있습니다.</p>}
            {r.result && <p>{r.result}</p>}
            <small>{r.trail.map((e) => e.state + ' ' + time(e.recorded)).join(' / ')}</small>
            {!mine && r.state === '접수' && (
              <div>
                <button
                  disabled={r.waiting}
                  onClick={() => save('review', { id: r.id, state: '처리 중' }, '검토를 시작했습니다.')}
                >
                  검토 시작
                </button>
              </div>
            )}
            {!mine && r.state === '처리 중' && (
              <div>
                <button onClick={() => open({ type: 'review', r })}>검토 및 처리</button>
              </div>
            )}
          </div>
        ))}
    </section>
  )
}

export function AccessModal(props) {
  const { view, modal, session, save, today } = props
  const { type, m, r } = modal
  const [field, set] = useState('contact'),
    [reject, deny] = useState(false),
    [event, select] = useState('')
  if (type === 'request')
    return (
      <Modal
        {...props}
        title="수정·증명서 신청"
        submit="신청 접수"
        onSubmit={(d) => save('submit', d, '신청이 접수됐습니다. 내 요청에서 확인하세요.')}
      >
        <Field
          label="요청 항목"
          name="field"
          onChange={(e) => set(e.target.value)}
          options={[
            ...['contact', 'career', 'education', 'licenses', 'skills'].map((k) => [k, columns[k]]),
            ['발령', '발령 정정'],
            '재직증명서',
          ]}
        />
        {field !== '재직증명서' && (
          <>
            {field !== '발령' && <p>현재 정보　{view.me[field] || '미등록'}</p>}
            <Field
              key={field}
              label={field === '발령' ? '정정할 발령과 희망 내용' : '희망 값'}
              name="value"
            />
          </>
        )}
      </Modal>
    )
  if (type === 'review') {
    const events = view.history.filter((e) => e.person === r.person && e.kind !== '이전')
    return (
      <Modal
        {...props}
        title={r.label + ' · ' + r.name}
        submit={reject ? '요청 반려' : '완료 처리'}
        onSubmit={(d) =>
          save(
            type,
            {
              id: r.id,
              state: reject ? '반려' : '완료',
              result: d.result,
              checked: r.current,
              correction: d,
            },
            '요청을 처리했습니다.',
          )
        }
      >
        {r.field !== '재직증명서' && (
          <>
            {r.field !== '발령' && (
              <p>
                신청 당시　{r.before || '미등록'}
                <br />
                현재 값　{r.current || '미등록'}
              </p>
            )}
            <strong>요청 내용　{r.value}</strong>
          </>
        )}
        <label>
          <input type="checkbox" checked={reject} onChange={(e) => deny(e.target.checked)} /> 반려하기
        </label>
        {reject || r.field === '재직증명서' ? (
          <Field key={String(reject)} name="result" label={reject ? '반려 사유' : '증명서 수령 방법'} />
        ) : (
          r.field === '발령' && (
            <>
              <Field
                label="정정할 발령"
                name="event"
                onChange={(e) => select(e.target.value)}
                options={[
                  ['', '발령 선택'],
                  ...events.map((e) => [e.id, e.day + ' · ' + e.kind + ' · ' + e.after]),
                ]}
              />
              {event && (
                <EventFields
                  key={event}
                  view={view}
                  today={today}
                  event={events.find((e) => e.id === event)}
                />
              )}
            </>
          )
        )}
        {!reject && r.before !== r.current && (
          <label>
            <input type="checkbox" required /> 변경된 원본과 요청 값을 다시 검토했습니다.
          </label>
        )}
      </Modal>
    )
  }
  return (
    <Modal
      {...props}
      title={m ? session.active.name + ' · ' + who(m.account) + ' 권한 변경' : '구성원 초대'}
      submit={m ? '권한 변경' : '초대 등록'}
      onSubmit={(d, f) =>
        save(
          type,
          {
            ...d,
            account: m?.account || d.account,
            permissions: new FormData(f).getAll('role'),
            active: !f.stop?.checked,
          },
          m ? '권한을 변경했습니다.' : '초대했습니다. 대상 계정에서 수락하세요.',
        )
      }
    >
      {!m && (
        <>
          <Field
            name="account"
            label="시연 계정"
            options={[
              ['', '계정 선택'],
              ...accounts
                .filter(([id]) => !view.members.some((m) => m.account === id))
                .map(([id, name]) => [id, name]),
            ]}
          />
          <small>초대는 7일 동안 유효합니다.</small>
        </>
      )}
      <div className="row">
        {Object.entries(roles).map(([id, label]) => (
          <label key={id}>
            <input type="checkbox" name="role" value={id} defaultChecked={m?.permissions.includes(id)} />
            {label}
          </label>
        ))}
      </div>
      <Field
        name="person"
        label="연결 직원"
        optional
        value={m?.person}
        options={[['', '연결 안 함'], ...view.candidates.map((p) => [p.id, p.name + ' · ' + p.number])]}
      />
      {m && (
        <label>
          <input type="checkbox" name="stop" defaultChecked={!m.active} /> {session.active.name}에서{' '}
          {who(m.account)} 계정 접근 중지
        </label>
      )}
    </Modal>
  )
}
