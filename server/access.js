import { randomUUID } from 'node:crypto'
import { check, employee, fields, required, stamp, profile, appoint } from './history.js'
import { accounts } from '../shared.js'

export const roles = { admin: '회사 관리자', hr: '인사 담당자', staff: '일반 직원' }
export const member = (company, account) =>
  company.members.find((m) => m.account === account && m.active)
export function manage(company, action, input, actor, current) {
  const { account, person = '', permissions } = input
  if (action === 'revoke') {
    const invite = company.invites.find((i) => i.id === input.id && i.state === '대기')
    check(invite, '초대 상태를 확인하세요.')
    invite.state = '철회'
  } else {
    check(
      accounts.some(([id]) => id === account),
      '계정을 확인하세요.',
    )
    check(
      Array.isArray(permissions) &&
        permissions.length &&
        permissions.every((r) => Object.hasOwn(roles, r)),
      '역할을 선택하세요.',
    )
    if (person) {
      check(
        current.some((p) => p.id === person && !p.exit),
        '재직 중인 직원을 선택하세요.',
      )
      check(
        !company.members.some((m) => m.person === person && m.account !== account),
        '이미 연결된 직원입니다.',
      )
    }
    check(person || !permissions.includes('staff'), '일반 직원 역할에는 직원 연결이 필요합니다.')
    const existing = company.members.find((m) => m.account === account)
    if (action === 'invite') {
      check(
        !existing &&
          !company.invites.some(
            (i) => i.account === account && i.state === '대기' && i.expires > Date.now(),
          ),
        '이미 등록하거나 초대한 계정입니다.',
      )
      company.invites.push({
        id: randomUUID(),
        account,
        person,
        permissions,
        state: '대기',
        expires: Date.now() + 7 * 86400000,
        ...stamp(actor),
      })
    } else {
      check(existing, '구성원을 확인하세요.')
      Object.assign(existing, { permissions, active: input.active === true, person })
    }
  }
  company.logs.push({ action, account, permissions, ...stamp(actor) })
}

export function accept(company, id, actor, current) {
  const invite = company.invites.find(
    (i) => i.id === id && i.account === actor && i.state === '대기' && i.expires > Date.now(),
  )
  check(invite, '유효한 초대가 없습니다. 재초대를 요청하세요.', 403)
  const { account, permissions, person } = invite
  check(
    !company.members.some((m) => m.account === actor || (person && m.person === person)),
    '이미 연결된 계정 또는 직원입니다.',
  )
  check(
    !person || current.some((p) => p.id === person && !p.exit),
    '연결할 수 없습니다. 재초대를 요청하세요.',
  )
  company.members.push({ account, person, permissions, active: true })
  invite.state = '수락'
}

export function enforceAccess(company, current) {
  for (const m of company.members) {
    if (m.person && current.some((p) => p.id === m.person && p.exit)) m.active = false
  }
  check(
    company.members.some((m) => m.active && m.permissions.includes('admin')),
    '마지막 관리자입니다. 먼저 다른 관리자를 지정하세요.',
  )
}

function original(person, field) {
  return field === '발령' ? JSON.stringify(person.events) : person[field] || ''
}

export function submit(company, input, user) {
  const p = employee(company, user.person)
  const { field } = input
  check(
    ['재직증명서', '발령', 'contact', 'career', 'education', 'licenses', 'skills'].includes(field),
    '요청 항목을 확인하세요.',
  )
  const value = field === '재직증명서' ? '' : required(input.value, '요청 내용', 500)
  const before = original(p, field)
  check(field === '재직증명서' || before !== value, '변경할 값을 입력하세요.')
  const entry = { state: '접수', ...stamp(user.account) }
  company.requests.push({
    id: randomUUID(),
    person: p.id,
    name: p.name,
    number: p.number,
    field,
    label: fields[field] || (field === '발령' ? '발령 정정' : '재직증명서'),
    before,
    value,
    ...entry,
    trail: [entry],
  })
}

export function requests(company, id) {
  return company.requests
    .filter((r) => !id || r.person === id)
    .map((r) => {
      const waiting =
        r.state === '접수' &&
        r.field !== '재직증명서' &&
        !company.members.some(
          (m) =>
            m.active && m.permissions.includes('hr') && m.account !== r.actor && m.person !== r.person,
        )
      return { ...r, waiting, current: original(employee(company, r.person), r.field) }
    })
}

export function review(company, input, user) {
  const r = company.requests.find((r) => r.id === input.id)
  check(r, '요청을 확인하세요.', 404)
  const p = employee(company, r.person)
  const state = input.state
  check(
    (r.state === '접수' && state === '처리 중') ||
      (r.state === '처리 중' && ['완료', '반려'].includes(state)),
    '이미 처리됐거나 상태가 바뀌었습니다. 다시 조회하세요.',
    409,
  )
  if (r.field !== '재직증명서' && state !== '반려')
    check(
      r.actor !== user.account && r.person !== user.person,
      '본인 요청은 다른 담당자가 처리해야 합니다.',
      403,
    )
  let result = ''
  if (state === '반려') result = required(input.result, '반려 사유', 500)
  if (state === '완료') {
    if (r.field === '재직증명서') result = required(input.result, '수령 방법', 500)
    else {
      check(input.checked === original(p, r.field), '원본이 변경됐습니다. 다시 검토하세요.', 409)
      if (r.field === '발령') {
        check(input.correction?.event, '정정할 발령을 선택하세요.')
        appoint(company, { ...input.correction, person: p.id }, user.account)
      } else profile(p, { [r.field]: r.value })
      result = '수정 반영'
    }
  }
  r.state = state
  r.result = result
  r.trail.push({ state, ...stamp(user.account) })
}
