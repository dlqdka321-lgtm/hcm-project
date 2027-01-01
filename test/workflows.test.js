import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { service } from '../server/service.js'
import { filterPeople } from '../shared.js'
import { today } from '../server/history.js'

function setup(t) {
  const db = service()
  t.after(() => db.close())
  function account(name) {
    const { token } = db.execute('login', { account: name })
    const call = (action, data = {}) => db.execute(action, data, token)
    const company = call('session').active?.id
    const view = (day = today()) => call('view', { company, day })
    const save = (action, data = {}) => call(action, { company, version: view().version, ...data })
    return { call, save, view, company }
  }
  return {
    hr: account('hr'),
    staff: account('staff'),
    admin: account('admin'),
    nara: account('nara'),
    guest: account('guest'),
    account,
    db,
  }
}
const forbidden = { status: 403 }
const april = { start: '2026-03-31', end: '2026-04-30' }

test('T01–04 개설, 동명이인과 사번, 이동일, 회사 전환과 비인가 접근', (t) => {
  const { guest, nara, db } = setup(t)
  assert.throws(() => db.execute('view', {}), { status: 401 })
  const { id: company } = guest.call('create', { name: '시연', since: '2025-01-01', hr: true })
  const call = (action, input = {}) => guest.call(action, { company, day: today(), ...input })
  const save = (action, input) => call(action, { ...input, version: call('view').version })
  for (const name of ['영업부', '운영부']) save('department', { name, code: name, day: '2025-01-01' })
  const [sales, ops] = call('view').departments
  const hire = { name: '김하늘', number: ' 001 ', day: '2026-02-01', dept: sales.id }
  save('hire', hire)
  assert.throws(() => save('hire', { ...hire, number: '001' }), /사번/)
  save('hire', { ...hire, number: '1' })
  const person = call('view').people[0].id
  save('appoint', { person, day: '2026-04-10', kind: '부서 이동', dept: ops.id })
  assert.equal(call('view', { day: '2026-01-31' }).people.length, 0)
  assert.equal(call('view', { day: '2026-04-09' }).people[0].department, '영업부')
  assert.equal(
    filterPeople(call('view', { day: '2026-04-10' }).people, {
      query: '001',
      dept: ops.id,
      status: '근무 중',
      employment: '정규직',
    }).length,
    1,
  )
  for (const action of ['switch', 'view', 'report', 'hire', 'profile', 'export', 'apply'])
    assert.throws(() => nara.call(action, { company, person, version: 1 }), forbidden)
  assert.deepEqual(nara.view().people, [])
  guest.call('create', { name: '다른 회사', since: today(), hr: false })
  assert.throws(() => call('view'), forbidden)
  guest.call('switch', { company })
  assert.equal(call('view').people.length, 2)
})

test('T01 초대 수락, 중복과 대상, 중지 및 마지막 관리자 보호', (t) => {
  const { hr, guest, staff, admin } = setup(t)
  assert.equal(admin.view().people, undefined)
  assert.throws(() => admin.save('export'), forbidden)
  hr.save('invite', { account: 'guest', permissions: ['hr'] })
  const invite = guest.call('session').invites[0]
  assert.throws(() => staff.call('accept', invite), forbidden)
  guest.call('accept', invite)
  assert.throws(() => guest.call('accept', invite), forbidden)
  assert.equal(guest.call('view', { company: 'gaon', day: today() }).people.length, 31)
  hr.save('member', { account: 'guest', permissions: ['hr'], active: false })
  assert.throws(() => guest.call('view', { company: 'gaon', day: today() }), forbidden)
  hr.save('member', { account: 'admin', permissions: ['admin'], active: false })
  assert.throws(() => hr.save('member', { account: 'hr', permissions: ['hr'], active: true }), /마지막/)
})

test('T02, T13 조직 개편, 순환과 폐지 거부, 하위 범위 유입 및 유출', (t) => {
  const { nara } = setup(t)
  const { save, view } = nara
  const day = '2026-01-01'
  for (const name of ['A', 'B']) save('department', { name, code: name, day })
  const [a, b] = view().departments
  save('department', { name: 'C', code: 'C', parent: a.id, day })
  const c = view().departments[2]
  for (const number of ['01', '02', '03']) save('hire', { name: '김하늘', day, dept: c.id, number })
  assert.throws(
    () => save('department', { id: a.id, name: 'A', parent: c.id, day: '2026-03-01' }),
    /순환/,
  )
  assert.throws(
    () => save('department', { id: c.id, name: 'C', closed: true, day: '2026-03-01' }),
    /소속/,
  )
  save('department', { id: c.id, name: '개편', parent: b.id, day: '2026-04-01' })
  assert.equal(view('2026-03-31').departments[2].title, 'A / C')
  assert.equal(view('2026-04-01').departments[2].title, 'B / 개편')
  assert.equal(save('report', { ...april, dept: a.id, subtree: true }).outgoing.length, 3)
  assert.equal(save('report', { ...april, dept: b.id, subtree: true }).incoming.length, 3)
  assert.equal(save('report', april).incoming.length, 0)
  save('hire', { name: '단기', number: '04', dept: b.id, day: '2026-04-03' })
  save('appoint', { person: view().people.at(-1).id, kind: '퇴사', day: '2026-04-29' })
  const report = save('report', april)
  assert.deepEqual([report.incoming.length, report.outgoing.length], [1, 1])
})

test('T05–06 휴직·복직·승진, 소급 정정의 원자성, 퇴사일부터 접근 중지', (t) => {
  const { hr, staff } = setup(t)
  const person = staff.view().me.id
  const move = hr.view().history.find((e) => e.person === person && e.kind === '부서 이동')
  const issue = (day, kind, extra) => hr.save('appoint', { person, day, kind, ...extra })
  issue('2026-04-11', move.kind, { event: move.id, dept: move.dept, reason: '일자 정정' })
  const at = (day) => hr.view(day).people.find((p) => p.id === person)
  assert.equal(at('2026-04-10').department, '영업부')
  assert.equal(hr.view().corrections.length, 1)
  assert.equal(hr.save('report', april).final.length, 30)
  issue('2026-05-01', '휴직')
  assert.throws(() => issue('2026-05-02', '휴직'), /기존 값/)
  issue('2026-05-03', '복직')
  issue('2026-05-03', '승진', { rank: '차장' })
  const before = hr.view()
  const event = before.history.find((e) => e.person === person && e.kind === '휴직').id
  assert.throws(() => issue('2026-05-04', '휴직', { event, reason: '날짜' }), /복직/)
  assert.throws(() => issue('2026-05-03', '퇴사'), /충돌/)
  assert.throws(() => issue('2099-01-01', '퇴사'), /미래/)
  assert.deepEqual(hr.view(), before)
  issue('2026-06-01', '퇴사')
  assert.throws(() => issue('2026-06-02', '승진', { rank: '부장' }), /퇴사 후/)
  assert.throws(() => staff.view(), forbidden)
  assert.equal(at('2026-05-31').rank, '차장')
  assert.equal(at('2026-06-01').status, '퇴사')
})

test('T07–09, T14 직원 공개 필드, 본인 승인 금지, 원본 변경 및 동시 처리', (t) => {
  const { staff, hr, admin } = setup(t)
  const { me, directory, people } = staff.view()
  assert.equal(people, undefined)
  assert.equal(directory.length, 29)
  assert.deepEqual(Object.keys(directory[0]), ['name', 'department', 'job', 'contact'])
  assert.throws(() => staff.save('hire'), forbidden)
  staff.save('submit', { person: 'foreign', field: 'contact', value: '010-0000-0000' })
  const { id, before } = hr.view().requests[0]
  hr.save('member', { account: 'staff', person: me.id, permissions: ['staff', 'hr'], active: true })
  assert.throws(() => staff.save('review', { id, state: '처리 중' }), forbidden)
  hr.save('review', { id, state: '처리 중' })
  hr.save('profile', { person: me.id, contact: '대표 번호' })
  assert.throws(() => hr.save('review', { id, state: '완료', checked: before }), { status: 409 })
  assert.equal(staff.view().personal[0].state, '처리 중')
  const version = hr.view().version
  hr.save('review', { id, state: '완료', checked: '대표 번호' })
  assert.throws(() => hr.save('review', { id, state: '반려', result: '오류', version }), { status: 409 })
  assert.equal(staff.view().me.contact, '010-0000-0000')
  staff.save('submit', { field: '재직증명서' })
  const cert = hr.view().requests.at(-1)
  hr.save('review', { id: cert.id, state: '처리 중' })
  for (const state of ['완료', '반려'])
    assert.throws(() => hr.save('review', { id: cert.id, state }), { status: 422 })
  admin.save('member', { account: 'hr', permissions: ['admin'], active: true })
  assert.throws(() => hr.save('review', { id: cert.id, state: '완료', result: '방문' }), forbidden)
  admin.save('member', { account: 'admin', permissions: ['admin', 'hr'], active: true })
  admin.save('review', { id: cert.id, state: '완료', result: '방문' })
  assert.equal(staff.view().personal.at(-1).result, '방문')
})

test('T10, T14 파일 중복·오류, 중복 확정 및 검토 후 권한 회수', (t) => {
  const { hr, admin } = setup(t)
  const row = { name: '하나', number: '050', day: '2026-01-01', code: 'OPS' }
  const file = {
    mode: '신규',
    rows: [
      row,
      { ...row, number: '051' },
      { ...row, number: '051' },
      { ...row, number: '052', code: 'X' },
    ],
  }
  const batch = hr.save('preview', file)
  assert.deepEqual(batch.counts, { 신규: 1, 수정: 0, '변경 없음': 0, 오류: 3 })
  assert.throws(() => hr.save('apply', { ticket: batch.ticket }), /오류/)
  assert.equal(hr.view().people.length, 31)
  assert.equal(hr.view().logs.at(-1).action, 'failed')
  file.rows = [row]
  const { ticket } = hr.save('preview', file)
  hr.save('apply', { ticket })
  assert.throws(() => hr.save('apply', { ticket }), { status: 409 })
  assert.equal(hr.save('preview', file).counts['변경 없음'], 1)
  const update = {
    mode: '수정',
    rows: [{ number: '050', code: 'SALES', rank: '대리', effective: '2026-04-01' }],
  }
  hr.save('apply', { ticket: hr.save('preview', update).ticket })
  assert.equal(hr.save('preview', update).counts['변경 없음'], 1)
  const staged = hr.save('preview', file)
  admin.save('member', { account: 'hr', active: true, permissions: ['admin'] })
  assert.throws(() => hr.save('apply', { ticket: staged.ticket }), forbidden)
})

test('T11 4월 말 전사와 부서별 대조, 집계 근거와 내보내기 일치', (t) => {
  const { hr } = setup(t)
  for (const [dept, expected] of [
    ['', [30, 1, 1, 30]],
    [hr.view().departments[0].id, [12, 0, 2, 10]],
    [hr.view().departments[1].id, [18, 2, 0, 20]],
  ]) {
    const r = hr.save('report', { ...april, dept })
    assert.deepEqual([r.initial.length, r.incoming.length, r.outgoing.length, r.final.length], expected)
    if (!dept) {
      assert.deepEqual(r.rates, ['3.33%', '3.33%'])
      assert.equal(r.leave.length, 1)
      assert.equal(r.tenure.flat().length, 30)
    } else if (expected[0] === 12)
      assert.deepEqual(
        r.outgoing.map((e) => e.label),
        ['전출', '퇴사'],
      )
    const result = hr.save('export', { day: april.end, filters: { dept } })
    assert.deepEqual(
      result.records.map((p) => p.number),
      r.final.map((p) => p.number),
    )
  }
})

test('T12 이전 전 자료 부족과 확인된 0명, 실제 입사일 구분', (t) => {
  const { nara } = setup(t)
  nara.save('department', { name: '기획', code: 'P', day: april.start })
  const input = {
    mode: '이전',
    since: april.start,
    rows: [{ number: '01', name: '가람', code: 'P', day: '2020-01-01' }],
  }
  nara.save('apply', { ticket: nara.save('preview', input).ticket })
  assert.equal(nara.view('2026-03-30').people, null)
  assert.equal(nara.view(april.start).people[0].hired, '2020-01-01')
  assert.equal(nara.save('report', { ...april, start: '2026-03-30' }).initial, undefined)
  assert.equal(nara.save('report', april).incoming.length, 0)
  assert.deepEqual(
    nara.save('report', april).tenure.map((bucket) => bucket.length),
    [0, 0, 0, 1],
  )
})

test('같은 날 같은 항목의 발령, 입사·퇴사 충돌과 잘못된 날짜를 거부한다', (t) => {
  const { hr, staff } = setup(t)
  const person = staff.view().me.id
  const appoint = (day, kind) => hr.save('appoint', { day, kind, person, rank: '부장' })
  assert.throws(() => appoint('2024-03-04', '승진'), /충돌/)
  assert.throws(() => appoint('2024-03-04', '퇴사'), /충돌/)
  assert.throws(() => appoint('2026-02-29', '휴직'), /날짜/)
  appoint('2026-05-01', '휴직')
  assert.throws(() => appoint('2026-05-01', '복직'), /충돌/)
  appoint('2026-05-01', '승진')
  assert.equal(staff.view().me.rank, '부장')
})

test('T14 실제 SQLite 기록 도중 실패하면 직원과 이력이 모두 롤백되고 재시작 후 실패 기록이 남는다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hris-test-'))
  const file = join(directory, 'test.sqlite')
  let app = service(file)
  try {
    const { token } = app.execute('login', { account: 'hr' })
    const call = (action, input = {}) =>
      app.execute(action, { company: 'gaon', version: 1, day: today(), ...input }, token)
    call('session')
    const before = call('view')
    const { ticket } = call('preview', {
      mode: '신규',
      rows: [{ number: 'test', name: '가상', day: '2026-01-01', code: 'OPS' }],
    })
    const injection = new DatabaseSync(file)
    injection.exec(
      "CREATE TRIGGER fail_batch AFTER UPDATE OF version ON companies BEGIN SELECT RAISE(ABORT,'test rollback'); END;",
    )
    injection.close()
    assert.throws(() => call('apply', { ticket }), /test rollback/)
    app.close()
    app = service(file)
    const after = call('view')
    assert.deepEqual(after.people, before.people)
    assert.deepEqual(after.history, before.history)
    assert.equal(after.logs.at(-1).count, 0)
    assert.equal(after.version, 1)
  } finally {
    app.close()
    rmSync(directory, { recursive: true })
  }
})
