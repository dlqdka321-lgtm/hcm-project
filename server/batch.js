import { appoint, check, date, employee, fields, hire, profile, replay, required } from './history.js'
import { columns } from '../shared.js'

function applyRow(company, row, mode, existing, actor) {
  const department = company.departments.find((d) => d.code === row.code)
  if (row.code) check(department, '부서 코드를 확인하세요.')
  if (row.status)
    check(
      ['근무 중', '휴직', '퇴사'].includes(row.status),
      '재직 상태는 근무 중, 휴직, 퇴사 중 하나입니다.',
    )
  if (!existing) {
    check(mode !== '수정', '등록된 사번을 입력하세요.')
    check(
      row.status !== '퇴사' && (mode === '이전' || row.status !== '휴직'),
      '재직 상태를 확인하세요. 신규 입사자는 근무 중이어야 합니다.',
    )
    hire(company, { ...row, dept: department?.id }, actor, mode === '이전')
    return '신규'
  }
  check(!row.day || row.day === existing.hired, '입사일은 인사카드에서 정정하세요.')
  const p = employee(company, existing.id)
  const diff = []
  if (row.name && row.name !== p.name) {
    diff.push(`이름 ${p.name} → ${row.name}`)
    p.name = required(row.name, '이름')
  }
  for (const key of Object.keys(fields))
    if (row[key] && row[key] !== p[key]) {
      diff.push(`${fields[key]} ${p[key] || '—'} → ${row[key]}`)
      profile(p, { [key]: row[key] })
    }
  const changes = {
    dept: '부서 이동',
    rank: '승진',
    employment: '고용 형태 변경',
    status: row.status === '근무 중' ? '복직' : row.status,
  }
  for (const [key, kind] of Object.entries(changes)) {
    const value = key === 'dept' ? department?.id : row[key]
    if (!value || value === existing[key]) continue
    check(row.effective, '발령 적용일을 입력하세요.')
    diff.push(
      `${kind} ${key === 'dept' ? existing.department : existing[key] || '—'} → ${key === 'dept' ? row.code : value}`,
    )
    appoint(company, { person: p.id, kind, day: row.effective, [key]: value }, actor)
  }
  check(!diff.length || mode === '수정', '이미 등록된 사번입니다. 수정 양식을 선택하세요.')
  return diff.join(' / ')
}

export function preview(original, { rows, mode, since }, actor) {
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= 500, '1~500행의 자료를 선택하세요.')
  check(['신규', '수정', '이전'].includes(mode), '처리 방식을 선택하세요.')
  const company = structuredClone(original)
  if (mode === '이전') {
    date(since)
    check(
      !company.people.length || company.baseline === since,
      '직원이 없는 회사에서 최초 이전을 시작하세요.',
    )
    company.since = since
    company.baseline = since
  }
  const people = replay(company).people
  const numbers = rows.map((r) => (typeof r?.number === 'string' ? r.number.trim() : ''))
  const counts = { 신규: 0, 수정: 0, '변경 없음': 0, 오류: 0 }
  const results = rows.map((raw, i) => {
    const number = numbers[i]
    const line = { line: i + 2, number }
    const index = company.people.findIndex((p) => p.number === number)
    const old = index < 0 ? null : structuredClone(company.people[index])
    const length = company.people.length
    try {
      required(number, '사번', 32)
      check(numbers.indexOf(number) === numbers.lastIndexOf(number), '파일 내 중복 사번을 제거하세요.')
      const row = Object.fromEntries(
        Object.keys(columns)
          .map((key) => [key, requiredCell(raw[key])])
          .filter(([, v]) => v),
      )
      const detail = applyRow(
        company,
        row,
        mode,
        people.find((p) => p.number === number),
        actor,
      )
      if (mode === '이전' && original.people.length)
        check(!detail, '이전이 완료됐습니다. 신규 또는 수정을 선택하세요.')
      if (detail) replay(company)
      line.type = !detail ? '변경 없음' : old ? '수정' : '신규'
      line.detail = old ? detail : Object.values(row).join(' · ')
    } catch (err) {
      if (!err.status) throw err
      company.people.length = length
      if (old) company.people[index] = old
      line.type = '오류'
      line.detail = err.message
    }
    counts[line.type]++
    return line
  })
  return { company, results, counts }
}

function requiredCell(value) {
  check(value == null || typeof value === 'string', '문자열로 입력하세요.')
  return value?.trim()
}
