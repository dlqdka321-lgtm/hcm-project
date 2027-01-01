import React, { useEffect, useState } from 'react'
import { Table, Notice, Person, Empty } from './ui.jsx'
import { People } from './people.jsx'

function previousMonth(day) {
  const end = new Date(day)
  end.setUTCDate(0)
  const start = new Date(end)
  start.setUTCDate(0)
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) }
}
const labels = {
  initial: '기초',
  incoming: '유입',
  outgoing: '유출',
  final: '기말',
  leave: '휴직',
  0: '1년 미만',
  1: '1년 이상 3년 미만',
  2: '3년 이상 5년 미만',
  3: '5년 이상',
}

export function Report({ view, request, today, open, run }) {
  const [period, set] = useState(() => previousMonth(today)),
    [result, display] = useState(null),
    [list, show] = useState('')
  function query(args) {
    run(async () => {
      display(null)
      show('')
      set(args)
      display(await request('report', args))
    })
  }
  useEffect(() => {
    query(period)
  }, [view.version])
  const data = result && { ...result, ...result.tenure }
  const card = (day) => (p) => open({ type: 'card', p, day })
  const counts = (keys) => (
    <div className="metrics">
      {keys.map((key) => (
        <button key={key} aria-pressed={list === key} onClick={() => show(key)}>
          <small>{labels[key]}</small>
          <strong>{data[key].length}명</strong>
        </button>
      ))}
    </div>
  )
  return (
    <>
      <form
        key={JSON.stringify(period)}
        className="panel row controls"
        onSubmit={(e) => {
          e.preventDefault()
          const f = e.target
          query({
            start: f.start.value,
            end: f.end.value,
            dept: f.dept.value,
            subtree: f.subtree.checked,
          })
        }}
      >
        <label>
          시작일
          <input type="date" required name="start" defaultValue={period.start} max={today} />
        </label>
        <label>
          종료일
          <input type="date" required name="end" defaultValue={period.end} max={today} />
        </label>
        <label>
          조직 범위
          <select name="dept" defaultValue={period.dept}>
            <option value="">전사</option>
            {(result?.org || view.org.map((d) => ({ ...d, name: d.versions.at(-1).name }))).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.code}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" name="subtree" defaultChecked={period.subtree} /> 하위 포함
        </label>
        <button className="primary">인원 비교</button>
        {view.id === 'gaon' && (
          <button type="button" onClick={() => query({ start: '2026-03-31', end: '2026-04-30' })}>
            2026년 4월 예시
          </button>
        )}
      </form>
      {data && (
        <>
          <section className="panel">
            <h2>
              {data.org.find((d) => d.id === data.dept)?.name || '전사'}{' '}
              {data.dept && (data.subtree ? '· 하위 포함' : '· 직접 소속')} 인원 변동
            </h2>
            <p>
              {data.start} 다음 날부터 {data.end}까지 · 재직 인원에 휴직 포함
            </p>
            {data.initial ? (
              counts(['initial', 'incoming', 'outgoing', 'final'])
            ) : (
              <Notice message={`자료 부족 · ${data.since}부터 명단을 확인할 수 있습니다.`} />
            )}
            {data.final && (
              <div className="row summary">
                {!data.initial && (
                  <button className="link" onClick={() => show('final')}>
                    기말 {data.final.length}명
                  </button>
                )}
                근무 중 {data.final.length - data.leave.length}명{' '}
                <button className="link" onClick={() => show('leave')}>
                  휴직 {data.leave.length}명
                </button>
                {data.rates && (
                  <span>
                    월간 입사율 {data.rates[0]} · 퇴사율 {data.rates[1]}
                  </span>
                )}
              </div>
            )}
            <small>
              기초 + 유입 − 유출 = 기말 · 전사 월간 비율은 월 입사자 또는 퇴사자 수를 전월 말과 당월 말
              평균 재직 인원으로 나눕니다.
            </small>
          </section>
          {list && (
            <section className="panel list">
              <div className="toolbar row between">
                <h2>
                  {labels[list]} 근거 · {data[list].length}명
                </h2>
                <button onClick={() => show('')}>보고서로 돌아가기</button>
              </div>
              {['incoming', 'outgoing'].includes(list) ? (
                <Table
                  title="변동 내역"
                  headers={['직원 · 사번', '사유', '적용일', '이전 부서', '이후 부서']}
                  rows={data[list].map((e) => [
                    <Person p={e.person} open={card(e.day)} />,
                    e.label,
                    e.day,
                    e.before,
                    e.after,
                  ])}
                />
              ) : (
                <People rows={data[list]} show={card(list === 'initial' ? data.start : data.end)} />
              )}
            </section>
          )}
          {data.final && (
            <>
              <section className="panel">
                <h2>근속 분포 · {data.end}</h2>
                <p>입사일부터 휴직 기간을 포함해 산정합니다.</p>
                {counts(['0', '1', '2', '3'])}
              </section>
              <section className="panel">
                <h2>월말 재직 인원</h2>
                {data.trend.map((t) => (
                  <button
                    className="trend"
                    key={t.day}
                    onClick={() =>
                      query({
                        ...period,
                        ...previousMonth(
                          new Date(Date.parse(t.day) + 86400000).toISOString().slice(0, 10),
                        ),
                      })
                    }
                  >
                    {t.day}
                    <span>
                      <i
                        style={{
                          width:
                            ((t.count || 0) * 100) /
                              Math.max(1, ...data.trend.map((v) => v.count || 0)) +
                            '%',
                        }}
                      />
                    </span>
                    {t.count === undefined ? '자료 부족' : t.count + '명 · 휴직 ' + t.leave + '명'}
                  </button>
                ))}
              </section>
            </>
          )}
        </>
      )}
    </>
  )
}
