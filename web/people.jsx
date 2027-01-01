import React, { useState } from 'react'
import { Plus, Download, Search, RotateCcw, ArrowRightLeft } from 'lucide-react'
import { Field, Table, Modal, Tag, Btn, Person, Empty, choose, time, who, korean } from './ui.jsx'
import { columns, filterPeople } from '../shared.js'

const profile = ['contact', 'job', 'career', 'education', 'licenses', 'skills']
const options = (org, day) =>
  org.flatMap((d) => {
    const v = d.versions.filter((v) => v.day <= day).at(-1)
    return v && !v.closed ? [[d.id, v.name + ' · ' + d.code]] : []
  })
const deptOptions = (org, day) => [['', '부서 선택'], ...options(org, day)]
const openCard = (open, day) => (p) => open({ type: 'card', p, day })
export function Roster({ view, open, day, change, run, request }) {
  const [filters, set] = useState({}),
    [sort, setSort] = useState('사번순')
  const [format, setFormat] = useState('xlsx')
  const rows = filterPeople(view.people || [], filters).sort((a, b) =>
    sort === '이름순'
      ? a.name.localeCompare(b.name, 'ko')
      : sort === '입사일순'
        ? a.hired.localeCompare(b.hired)
        : a.number.localeCompare(b.number),
  )
  function bind(key) {
    return { value: filters[key] || '', onChange: (e) => set({ ...filters, [key]: e.target.value }) }
  }
  function download() {
    run(async () => {
      const { write } = await import('./files.js')
      const { records } = await request('export', { day, filters })
      await write(records, format, '직원명단_' + day)
    })
  }
  return (
    <>
      <section className="panel filters">
        <label>
          직원 검색
          <div className="search">
            <Search size={17} />
            <input type="search" placeholder="이름 또는 사번" {...bind('query')} />
          </div>
        </label>
        <label>
          부서
          <select {...bind('dept')}>
            <option value="">전체 부서</option>
            {view.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} · {d.code}
              </option>
            ))}
            {filters.dept && !view.departments.some((d) => d.id === filters.dept) && (
              <option value={filters.dept}>해당일 미운영</option>
            )}
          </select>
        </label>
        <label>
          재직 상태
          <select {...bind('status')}>
            <option value="">재직 (휴직 포함)</option>
            <option>근무 중</option>
            <option>휴직</option>
            <option>퇴사</option>
            <option>전체</option>
          </select>
        </label>
        <label>
          고용 형태
          <select {...bind('employment')}>
            <option value="">전체 고용 형태</option>
            {[
              ...new Set(
                [...(view.people || []).map((p) => p.employment), filters.employment].filter(Boolean),
              ),
            ].map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <button className="link" onClick={() => set({})}>
          <RotateCcw size={15} />
          초기화
        </button>
      </section>
      <section className="panel list">
        <div className="toolbar row between">
          <div className="row">
            <h2>
              직원 <em>{view.people && rows.length + '명'}</em>
            </h2>
            <select
              className="plain"
              aria-label="목록 정렬"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option>사번순</option>
              <option>이름순</option>
              <option>입사일순</option>
            </select>
          </div>
          <div className="row">
            <select
              className="plain"
              aria-label="내보내기 형식"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              <option value="xlsx">Excel</option>
              <option value="csv">CSV</option>
            </select>
            <Btn icon={Download} disabled={!view.people} onClick={download}>
              내보내기
            </Btn>
            <Btn primary icon={Plus} onClick={() => open({ type: 'hire' })}>
              직원 등록
            </Btn>
          </div>
        </div>
        {!view.people ? (
          <Empty>
            {view.since}부터 명단을 확인할 수 있습니다.{' '}
            <button onClick={() => change(view.since)}>첫 명단 보기</button>
          </Empty>
        ) : !rows.length ? (
          <Empty>
            조건과 일치하는 직원이 없습니다. <button onClick={() => set({})}>검색 조건 초기화</button>
          </Empty>
        ) : (
          <People rows={rows} show={openCard(open, day)} />
        )}
      </section>
    </>
  )
}

export function People({ rows, show }) {
  return (
    <Table
      title="직원 명단"
      headers={[
        '이름 · 사번',
        '소속 부서',
        '재직 상태',
        '직무',
        '직급',
        '고용 형태',
        '입사일',
        ...(rows.some((p) => p.exit) ? ['퇴사일'] : []),
      ]}
      rows={rows.map((p) => [
        <Person p={p} open={show} />,
        p.exit ? '마지막 · ' + p.department : p.department,
        <Tag value={p.status} />,
        p.job,
        p.rank,
        p.employment,
        p.hired,
        ...(rows.some((p) => p.exit) ? [p.exit] : []),
      ])}
    />
  )
}

export function Org({ view, day, open, change }) {
  const [id, select] = useState(''),
    [subtree, include] = useState(false)
  const dept = view.departments.find((d) => d.id === id) || view.departments[0]
  function tree(parent) {
    return view.departments
      .filter((d) => d.parent === parent)
      .map((d) => (
        <ui5-tree-item
          key={d.id}
          data-id={d.id}
          text={d.name + ' · ' + d.code}
          expanded={true}
          selected={dept.id === d.id}
        >
          {tree(d.id)}
        </ui5-tree-item>
      ))
  }
  const direct = view.people?.filter((p) => !p.exit && p.dept === dept?.id) || []
  const all = view.people?.filter((p) => p.path.includes(dept?.id)) || []
  return (
    <div className="split">
      <section className="panel">
        <div className="row between">
          <h2>부서 구조</h2>
          <Btn primary icon={Plus} onClick={() => open({ type: 'department' })}>
            부서 생성
          </Btn>
        </div>
        {dept ? (
          <ui5-tree
            accessible-name="부서 선택"
            selection-mode="Single"
            onitem-click={(e) => select(e.detail.item.dataset.id)}
          >
            {tree('')}
          </ui5-tree>
        ) : (
          <Empty>이 날짜에 개설된 부서가 없습니다.</Empty>
        )}
      </section>
      <section className="panel list">
        {dept && (
          <div className="toolbar">
            <div className="row between">
              <h2>{dept.title}</h2>
              <Btn onClick={() => open({ type: 'department', dept })}>부서 변경</Btn>
            </div>
            <p>
              부서장 {view.people?.find((p) => p.id === dept.lead)?.name || '미지정'} · {dept.day} 적용
            </p>
            {view.people && (
              <label>
                <input type="checkbox" checked={subtree} onChange={(e) => include(e.target.checked)} />{' '}
                하위 부서 포함 {all.length}명 · 직접 소속 {direct.length}명
              </label>
            )}
          </div>
        )}
        {view.people ? (
          <People rows={subtree ? all : direct} show={openCard(open, day)} />
        ) : (
          <Empty>
            자료 부족 · <button onClick={() => change(view.since)}>{view.since}부터 조회</button>
          </Empty>
        )}
      </section>
    </div>
  )
}

export function Changes({ view, open }) {
  const [query, set] = useState('')
  const list = view.history.filter((e) => e.name.includes(query) || e.number.includes(query)).reverse()
  return (
    <section className="panel list">
      <div className="toolbar row between">
        <input
          type="search"
          aria-label="직원 검색"
          placeholder="이름 또는 사번"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        <Btn primary icon={Plus} onClick={() => open({ type: 'appoint' })}>
          발령 등록
        </Btn>
      </div>
      <Table
        title="인사 변동"
        headers={['직원 · 사번', '적용일', '발령', '변경 전', '변경 후', '작업']}
        rows={list.map((e) => [
          e.name + ' · ' + e.number,
          e.day,
          e.kind,
          e.before,
          e.after,
          e.kind !== '이전' && (
            <button
              className="link"
              onClick={() =>
                open({ type: 'appoint', event: e, p: view.current.find((p) => p.id === e.person) })
              }
            >
              정정
            </button>
          ),
        ])}
      />
    </section>
  )
}

export function Details({ p }) {
  return (
    <>
      <dl>
        {[
          ['소속', p.exit ? '마지막 · ' + p.department : p.department],
          ['상태', p.status],
          ['직급', p.rank],
          ['고용 형태', p.employment],
          ['입사일', p.hired],
          ['퇴사일', p.exit],
        ].map(([label, v]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{v || '—'}</dd>
          </div>
        ))}
      </dl>
      <h3>프로필 · 현재 정보</h3>
      <dl>
        {profile.map((k) => (
          <div key={k}>
            <dt>{columns[k]}</dt>
            <dd>{p[k] || '—'}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

export function EventFields({ view, event, today, initial }) {
  const [kind, set] = useState(event?.kind || '부서 이동'),
    [day, change] = useState(event?.day || initial || today)
  return (
    <div className="grid">
      {event ? (
        <div className="wide">
          <h3>
            {event.kind} · {event.day}
          </h3>
          기존 기록　{event.before || '—'} → {event.after}
        </div>
      ) : (
        <Field
          name="kind"
          label="발령 종류"
          options={['부서 이동', '승진', '휴직', '복직', '퇴사', '고용 형태 변경']}
          onChange={(e) => set(e.target.value)}
        />
      )}
      <Field
        name="day"
        label="적용일"
        type="date"
        value={day}
        max={today}
        onChange={(e) => change(e.target.value)}
      />
      {['입사', '부서 이동'].includes(kind) && (
        <Field
          name="dept"
          label="주 소속"
          key={day}
          options={deptOptions(view.org, day)}
          value={event?.dept}
        />
      )}
      {['입사', '승진'].includes(kind) && (
        <Field name="rank" label="직급" optional={kind === '입사'} value={event?.rank} />
      )}
      {['입사', '고용 형태 변경'].includes(kind) && (
        <Field name="employment" label="고용 형태" value={event?.employment} />
      )}
      {kind === '퇴사' && (
        <p className="wide">퇴사일부터 재직 인원에서 제외하며 회사 접근이 중지됩니다.</p>
      )}
      {event && <Field name="reason" label="정정 사유" wide />}
    </div>
  )
}

export function PersonnelModal(props) {
  const { view, modal, open, save, day, today } = props
  const { type, p, event, dept } = modal
  const [start, set] = useState(day)
  const title = p && p.name + ' · ' + p.number
  const history = view.history.filter((e) => e.person === p?.id).reverse()
  if (type === 'card') {
    const corrections = view.corrections.filter((c) => c.person === p.id)
    const describe = (e) =>
      [
        e.day,
        e.kind,
        view.org
          .find((d) => d.id === e.dept)
          ?.versions.filter((v) => v.day <= e.day)
          .at(-1)?.name,
        e.rank,
        e.employment,
      ]
        .filter(Boolean)
        .join(' · ')
    return (
      <Modal {...props} title={title}>
        <div className="row between">
          <strong>{korean(modal.day)} 기준</strong>
          <div className="row">
            <Btn onClick={() => open({ type: 'profile', p })}>프로필 수정</Btn>
            <Btn primary icon={ArrowRightLeft} onClick={() => open({ type: 'appoint', p })}>
              발령 등록
            </Btn>
          </div>
        </div>
        <Details p={p} />
        <h3>전체 인사 이력</h3>
        {history.map((e) => (
          <div className="event row between" key={e.id}>
            <div>
              <strong>
                {e.day}　{e.kind}
              </strong>
              <p>
                {e.before || '—'} → {e.after}
              </p>
              <small>
                기록 {who(e.actor)} · {time(e.recorded)}
              </small>
            </div>
            {e.kind !== '이전' && (
              <button type="button" onClick={() => open({ type: 'appoint', event: e, p })}>
                정정
              </button>
            )}
          </div>
        ))}
        {!!corrections.length && <h3>정정 기록</h3>}
        {corrections.map((c, i) => (
          <div className="event" key={i}>
            {describe(c.before)} → {describe(c.after)}
            <p>{c.reason}</p>
            <small>
              {who(c.actor)} · {time(c.recorded)}
            </small>
          </div>
        ))}
      </Modal>
    )
  }
  if (type === 'department')
    return (
      <Modal
        {...props}
        title={dept ? '부서 변경' : '부서 생성'}
        submit={dept ? '변경 반영' : '부서 생성'}
        onSubmit={(d, f) =>
          save(
            type,
            { ...d, id: dept?.id, closed: !!f.closed?.checked },
            d.name + ' 부서 기록을 반영했습니다.',
            d.day,
          )
        }
      >
        <div className="grid">
          <Field label="부서명" name="name" value={dept?.name} />
          {!dept && <Field label="부서 코드" name="code" placeholder="예) SALES" />}
          <Field
            label="적용일"
            type="date"
            name="day"
            value={start}
            max={today}
            onChange={(e) => set(e.target.value)}
          />
          <Field
            label="상위 부서"
            name="parent"
            value={dept?.parent}
            optional
            options={[
              ['', '최상위 부서'],
              ...options(view.org, start).filter(([id]) => id !== dept?.id),
            ]}
          />
          <Field
            label="부서장"
            name="lead"
            value={dept?.lead}
            optional
            options={[['', '미지정'], ...view.current.map((p) => [p.id, p.name + ' · ' + p.number])]}
          />
          {dept && (
            <label className="wide">
              <input type="checkbox" name="closed" /> 적용일부터 부서 폐지
            </label>
          )}
        </div>
      </Modal>
    )
  if (type === 'appoint')
    return (
      <Modal
        {...props}
        title={(event ? '발령 정정' : '발령 등록') + (p ? ' · ' + title : '')}
        submit={event ? '정정 반영' : '발령 등록'}
        onSubmit={(d) =>
          save(
            type,
            { ...d, person: p?.id || d.person, event: event?.id },
            d.day + ' 발령을 반영했습니다.',
            d.day,
          )
        }
      >
        {!p && (
          <Field
            name="person"
            label="직원"
            options={choose(
              view.current.map((v) => ({ ...v, title: v.name + ' · ' + v.number })),
              '직원 선택',
            )}
          />
        )}
        <EventFields view={view} event={event} initial={day} today={today} />
      </Modal>
    )
  return (
    <Modal
      {...props}
      title={p ? title + ' · 현재 프로필' : '직원 등록'}
      submit={p ? '프로필 수정' : '직원 등록'}
      onSubmit={(d) =>
        save(
          type,
          { ...d, person: p?.id },
          p ? '프로필을 수정했습니다.' : d.name + ' 직원을 등록했습니다.',
          d.day > day ? d.day : day,
        )
      }
    >
      <div className="grid">
        {!p && (
          <>
            <Field name="number" label="사번" placeholder="예) 0032" />
            <Field name="name" label="이름" />
            <Field
              name="day"
              type="date"
              label="입사일"
              value={day}
              max={today}
              onChange={(e) => set(e.target.value)}
            />
            <Field name="dept" label="주 소속" options={deptOptions(view.org, start)} />
            {!options(view.org, start).length && (
              <p className="wide">입사일에 유효한 부서가 없습니다. 조직에서 부서를 먼저 생성하세요.</p>
            )}
            <Field name="rank" label="직급" optional />
            <Field name="employment" label="고용 형태" value="정규직" />
          </>
        )}
        {profile.map((k) => (
          <Field key={k} label={columns[k]} name={k} optional value={p?.[k]} />
        ))}
      </div>
    </Modal>
  )
}
