import { randomUUID } from 'node:crypto'

export class Problem extends Error {
  constructor(message, status = 422) {
    super(message)
    this.status = status
  }
}

export function check(ok, message, status) {
  if (!ok) throw new Problem(message, status)
}

export const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
export const stamp = (actor) => ({ actor, recorded: new Date().toISOString() })
export function required(value, field, max = 80) {
  check(
    typeof value === 'string' && value.trim() && value.trim().length <= max,
    `${field} 항목을 확인해 주세요. 1~${max}자로 입력하세요.`,
  )
  return value.trim()
}
export function date(value) {
  check(
    typeof value === 'string' &&
      /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().startsWith(value),
    '유효한 날짜를 입력하세요.',
  )
  check(value <= today(), '미래 날짜는 선택할 수 없습니다.')
  return value
}

export const fields = {
  contact: '업무 연락처',
  job: '직무',
  career: '경력',
  education: '학력',
  licenses: '자격',
  skills: '보유 기술',
}
export function profile(person, input) {
  for (const [key, label] of Object.entries(fields)) {
    if (Object.hasOwn(input, key))
      person[key] = input[key] === '' ? '' : required(input[key], label, 500)
  }
}

export function createCompany(name, since) {
  return {
    name: required(name, '회사명'),
    since: date(since),
    departments: [],
    people: [],
    corrections: [],
    requests: [],
    logs: [],
  }
}

export function department(company, input, actor) {
  const day = date(input.day)
  let dept = company.departments.find((d) => d.id === input.id)
  if (!input.id) {
    const code = required(input.code, '부서 코드', 32)
    check(!company.departments.some((d) => d.code === code), '이미 사용한 부서 코드입니다.')
    dept = { id: randomUUID(), code, versions: [] }
    company.departments.push(dept)
  } else {
    check(dept, '부서를 확인하세요.')
    check(
      !dept.versions.some((v) => v.day >= day || v.closed),
      '마지막 부서 변경일 이후의 날짜를 선택하세요. 폐지된 부서는 변경할 수 없습니다.',
    )
  }
  dept.versions.push({
    day,
    name: required(input.name, '부서명'),
    parent: input.parent || '',
    lead: input.lead || '',
    closed: input.closed === true,
    ...stamp(actor),
  })
  return dept.id
}

export function hire(company, input, actor, baseline = false) {
  const number = required(input.number, '사번', 32)
  check(
    !company.people.some((p) => p.number === number),
    '같은 사번이 있습니다. 퇴사자를 포함해 다른 사번을 사용하세요.',
  )
  const hired = date(input.day)
  if (baseline) check(hired <= company.since, '입사일은 명단 기준일 이하여야 합니다.')
  const person = { id: randomUUID(), number, name: required(input.name, '이름'), events: [] }
  profile(person, input)
  person.events.push({
    id: randomUUID(),
    day: baseline ? company.since : hired,
    kind: baseline ? '이전' : '입사',
    hired,
    dept: required(input.dept, '주 소속'),
    rank: input.rank ? required(input.rank, '직급') : '',
    employment: required(input.employment || '정규직', '고용 형태'),
    status: baseline && input.status === '휴직' ? '휴직' : '근무 중',
    ...stamp(actor),
  })
  company.people.push(person)
  return person.id
}

const types = new Map([
  ['부서 이동', 'dept'],
  ['승진', 'rank'],
  ['고용 형태 변경', 'employment'],
  ['휴직', 'status'],
  ['복직', 'status'],
  ['퇴사', 'status'],
])

export function employee(company, id) {
  const person = company.people.find((p) => p.id === id)
  check(person, '직원을 확인할 수 없습니다.', 404)
  return person
}

export function appoint(company, input, actor) {
  const person = employee(company, input.person)
  const original = person.events.find((e) => e.id === input.event)
  if (input.event) check(original, '정정할 이력을 확인하세요.')
  const kind = original?.kind ?? input.kind
  const day = date(input.day)
  const next = original ? { ...original, day } : { id: randomUUID(), day, kind, ...stamp(actor) }
  if (original && kind === '입사') {
    next.hired = day
    next.dept = required(input.dept, '주 소속')
    next.rank = input.rank ? required(input.rank, '직급') : ''
    next.employment = required(input.employment, '고용 형태')
  } else {
    check(types.has(kind), '발령 종류를 확인하세요.')
    const key = types.get(kind)
    if (key !== 'status')
      next[key] = required(
        input[key],
        { dept: '이동 부서', rank: '새 직급', employment: '고용 형태' }[key],
      )
  }
  if (original) {
    check(JSON.stringify(original) !== JSON.stringify(next), '기존 이력과 다른 값을 입력하세요.')
    company.corrections.push({
      person: person.id,
      before: original,
      after: next,
      reason: required(input.reason, '정정 사유', 500),
      ...stamp(actor),
    })
    person.events[person.events.indexOf(original)] = next
  } else person.events.push(next)
}

// A day is atomic. Apply the hierarchy first, then appointments, then validate
// closing departments against the resulting roster. Replay through today even
// for a backdated edit so a later conflict aborts the entire transaction.
export function replay(company, until = today()) {
  const days = new Map(),
    org = new Map(),
    staff = new Map(),
    history = [],
    flows = []
  function bucket(day) {
    if (!days.has(day)) days.set(day, { org: [], events: [] })
    return days.get(day)
  }
  for (const { id, code, versions } of company.departments)
    for (const version of versions)
      if (version.day <= until) bucket(version.day).org.push({ id, code, ...version })
  for (const { events, ...person } of company.people)
    for (const e of events) if (e.day <= until) bucket(e.day).events.push({ person, e })

  function path(id) {
    const ids = []
    while (id && org.has(id)) {
      check(!ids.includes(id), '상위 부서가 순환합니다.')
      ids.push(id)
      id = org.get(id).parent
    }
    return ids
  }
  function flow(day, p, kind, from, to) {
    flows.push({
      day,
      id: p.id,
      number: p.number,
      name: p.name,
      kind,
      from,
      to,
      before: org.get(from[0])?.name || '',
      after: org.get(to[0])?.name || '',
    })
  }
  for (const day of [...days.keys()].sort()) {
    const flowStart = flows.length
    const batch = days.get(day)
    const oldPaths = new Map()
    if (batch.org.length) {
      for (const p of staff.values()) if (p.status !== '퇴사') oldPaths.set(p.id, path(p.dept))
      for (const d of batch.org) org.set(d.id, d)
      for (const d of org.values()) {
        if (d.closed) continue
        check(
          !d.parent || (org.has(d.parent) && !org.get(d.parent).closed),
          `${day} · ${d.name}의 상위 부서를 먼저 변경하세요.`,
        )
        path(d.id)
      }
      for (const [id, from] of oldPaths) {
        const p = staff.get(id),
          to = path(p.dept)
        if (from.join() !== to.join()) flow(day, p, '조직 개편', from, to)
      }
    }
    const changed = new Map()
    for (const { person, e } of batch.events) {
      const { id, name } = person
      const p = staff.get(id)
      const reason = `${day} · ${name}(${person.number}) ${e.kind} · `
      const first = e.kind === '입사' || e.kind === '이전'
      const key = types.get(e.kind)
      const seen = changed.get(id) || new Set()
      check(
        !seen.has(key) && !seen.has('퇴사') && !(seen.size && e.kind === '퇴사'),
        reason + '같은 날의 발령이 충돌합니다. 기존 이력을 정정하세요.',
      )
      seen.add(key)
      if (e.kind === '퇴사') seen.add(e.kind)
      changed.set(id, seen)
      let before = '',
        after = ''
      if (first) {
        for (const field of ['dept', 'status', 'rank', 'employment']) seen.add(field)
        check(!p, reason + '이미 등록한 직원입니다.')
        staff.set(id, {
          ...person,
          hired: e.hired,
          dept: e.dept,
          status: e.status,
          rank: e.rank,
          employment: e.employment,
        })
        after = [org.get(e.dept)?.name, e.rank, e.employment, e.status].filter(Boolean).join(' · ')
        if (e.kind === '입사') flow(day, person, e.kind, [], path(e.dept))
      } else {
        check(p && p.status !== '퇴사', reason + '입사 전이나 퇴사 후에는 발령할 수 없습니다.')
        if (key === 'status') {
          before = p.status
          check(e.kind !== '복직' || before === '휴직', reason + '휴직 중에만 복직할 수 있습니다.')
          after = e.kind === '복직' ? '근무 중' : e.kind
          if (e.kind === '퇴사') {
            flow(day, p, e.kind, path(p.dept), [])
            p.exit = day
            p.lastDept = org.get(p.dept)?.name
          }
        } else {
          before = key === 'dept' ? org.get(p.dept)?.name : p[key]
          after = key === 'dept' ? org.get(e.dept)?.name : e[key]
          if (key === 'dept') flow(day, p, e.kind, path(p.dept), path(e.dept))
        }
        const value = key === 'status' ? after : e[key]
        check(value !== p[key], reason + '기존 값과 같습니다. 발령 순서를 확인하세요.')
        p[key] = value
      }
      history.push({ ...e, person: id, name, number: person.number, before, after })
    }
    for (let i = flowStart; i < flows.length; i++) {
      const event = flows[i],
        p = staff.get(event.id)
      event.person = { ...p, department: p.lastDept || org.get(p.dept)?.name }
    }
    for (const p of staff.values()) {
      if (p.status !== '퇴사')
        check(
          org.has(p.dept) && !org.get(p.dept).closed,
          `${day} · ${p.name}(${p.number})의 소속이 유효하지 않습니다. 부서 생성일 또는 이동일을 확인하세요.`,
        )
    }
    for (const d of org.values()) {
      if (!d.closed && d.lead)
        check(
          staff.has(d.lead) && !staff.get(d.lead).exit,
          `${day} · ${d.name}의 부서장을 변경하거나 해제하세요.`,
        )
    }
  }
  const departments = [...org.values()]
    .filter((d) => !d.closed)
    .map((d) => ({
      ...d,
      path: path(d.id),
      title: path(d.id)
        .reverse()
        .map((id) => org.get(id).name)
        .join(' / '),
    }))
  const people = [...staff.values()].map((p) => ({
    ...p,
    department: p.lastDept || org.get(p.dept)?.name,
    path: p.exit ? [] : path(p.dept),
  }))
  return { departments, people, history, flows }
}
