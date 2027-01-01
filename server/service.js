import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { gaon } from './demo.js'
import {
  appoint,
  check,
  createCompany,
  date,
  department,
  employee,
  hire,
  profile,
  replay,
  stamp,
  today,
} from './history.js'
import { accept, enforceAccess, manage, member, requests, review, submit } from './access.js'
import { report } from './report.js'
import { preview } from './batch.js'
import { filterPeople, accounts } from '../shared.js'

function initialize(company, account, hr = true) {
  company.members = [{ account, active: true, permissions: hr ? ['admin', 'hr'] : ['admin'] }]
  company.invites = []
  return company
}
function guard(ok) {
  check(ok, '이 회사의 자료에 접근할 권한이 없습니다.', 403)
}

export function service(file = ':memory:') {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY, version INTEGER, body TEXT);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, actor TEXT, company TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS previews (token TEXT PRIMARY KEY, company TEXT, version INTEGER, body TEXT);
  `)
  const insert = db.prepare('INSERT INTO companies VALUES (?,1,?)')
  if (!db.prepare('SELECT id FROM companies LIMIT 1').get()) {
    const demo = initialize(gaon(), 'hr')
    demo.members.push(
      { account: 'staff', active: true, permissions: ['staff'], person: demo.people[0].id },
      { account: 'admin', active: true, permissions: ['admin'] },
    )
    insert.run('gaon', JSON.stringify(demo))
    insert.run('nara', JSON.stringify(initialize(createCompany('나래', '2021-01-01'), 'nara')))
  }

  function run(action, input, token) {
    check(input && typeof input === 'object' && !Array.isArray(input), '입력 형식을 확인하세요.')
    if (action === 'login') {
      const actor = input.account
      guard(accounts.some(([id]) => id === actor))
      const key = randomUUID()
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
      db.prepare('DELETE FROM previews WHERE token NOT IN (SELECT token FROM sessions)').run()
      db.prepare('INSERT INTO sessions VALUES (?,?,NULL,?)').run(key, actor, Date.now() + 8 * 3600000)
      return { token: key }
    }
    const session = db
      .prepare('SELECT * FROM sessions WHERE token=? AND expires>?')
      .get(token || '', Date.now())
    check(session, '시연 계정을 선택해 주세요.', 401)
    const { actor } = session
    const select = (id) => db.prepare('UPDATE sessions SET company=? WHERE token=?').run(id, token)
    if (action === 'logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(token)
      db.prepare('DELETE FROM previews WHERE token=?').run(token)
      return {}
    }
    if (action === 'session') {
      const companies = [],
        invites = []
      for (const { id, body } of db.prepare('SELECT id,body FROM companies').all()) {
        const c = JSON.parse(body),
          user = member(c, actor)
        if (user) companies.push({ id, name: c.name, permissions: user.permissions })
        for (const i of c.invites)
          if (i.account === actor && i.state === '대기' && i.expires > Date.now())
            invites.push({ id: i.id, company: id, name: c.name, permissions: i.permissions })
      }
      const active = companies.find((c) => c.id === session.company) || companies[0]
      select(active?.id || null)
      return { actor, active, companies, invites, today: today() }
    }
    if (action === 'create') {
      const id = randomUUID()
      insert.run(
        id,
        JSON.stringify(initialize(createCompany(input.name, input.since), actor, input.hr === true)),
      )
      select(id)
      return { id }
    }
    guard(typeof input.company === 'string')
    const row = db.prepare('SELECT * FROM companies WHERE id=?').get(input.company)
    guard(row)
    const { id, version } = row
    let company = JSON.parse(row.body)
    const user = member(company, actor)
    if (action === 'switch') {
      guard(user)
      select(id)
      return {}
    }
    if (action === 'accept') {
      accept(company, input.id, actor, replay(company).people)
      select(id)
    } else {
      guard(user && session.company === id)
      const can = (role) => user.permissions.includes(role)
      if (action === 'view') {
        const day = date(input.day)
        const out = {
          id,
          version,
          day,
          since: company.since,
          permissions: user.permissions,
          person: user.person,
        }
        const current = replay(company)
        if (can('hr')) {
          const at = day === today() ? current : replay(company, day)
          Object.assign(out, {
            people: day < company.since ? null : at.people,
            departments: at.departments,
            history: current.history,
            corrections: company.corrections,
            current: current.people,
            org: company.departments,
            requests: requests(company),
            logs: company.logs.filter((l) => ['import', 'export', 'failed'].includes(l.action)),
          })
        }
        if (can('admin')) {
          Object.assign(out, {
            members: company.members,
            invites: company.invites.map((i) =>
              i.state === '대기' && i.expires < Date.now() ? { ...i, state: '만료' } : i,
            ),
            candidates: current.people
              .filter((p) => !p.exit)
              .map(({ id, number, name }) => ({ id, number, name })),
          })
        }
        if (can('staff') && user.person) {
          out.me = current.people.find((p) => p.id === user.person)
          out.mine = current.history
            .filter((e) => e.person === user.person)
            .map(({ day, kind, before, after }) => ({ day, kind, before, after }))
          out.personal = requests(company, user.person)
          out.directory = current.people
            .filter((p) => p.status === '근무 중')
            .map(({ name, department, job, contact }) => ({ name, department, job, contact }))
        }
        return out
      }
      const role = ['invite', 'revoke', 'member'].includes(action)
        ? 'admin'
        : action === 'submit'
          ? 'staff'
          : 'hr'
      guard(can(role))
      check(input.version === version, '자료가 변경됐습니다. 새로고침 후 다시 확인하세요.', 409)
      if (action === 'report') return report(company, input.start, input.end, input.dept, input.subtree)
      if (action === 'export') {
        check(date(input.day) >= company.since, '자료가 부족합니다.')
        const snapshot = replay(company, input.day)
        const records = filterPeople(snapshot.people, input.filters).map((p) => ({
          ...p,
          day: p.hired,
          code: company.departments.find((d) => d.id === p.dept)?.code,
        }))
        company.logs.push({ action, count: records.length, ...stamp(actor) })
        db.prepare('UPDATE companies SET body=? WHERE id=?').run(JSON.stringify(company), id)
        return { records }
      }
      if (action === 'preview') {
        const { results, counts } = preview(company, input, actor)
        const ticket = randomUUID()
        db.prepare('INSERT OR REPLACE INTO previews VALUES (?,?,?,?)').run(
          token,
          id,
          version,
          JSON.stringify({ ...input, ticket, counts }),
        )
        return { results, counts, ticket }
      }
      switch (action) {
        case 'cancel': {
          db.prepare('DELETE FROM previews WHERE token=? AND company=?').run(token, id)
          return {}
        }
        case 'apply': {
          const staged = db
            .prepare('SELECT body FROM previews WHERE token=? AND company=? AND version=?')
            .get(token, id, version)
          check(staged, '파일을 다시 검토하세요.', 409)
          const data = JSON.parse(staged.body)
          check(data.ticket === input.ticket, '최신 파일을 확인하세요.', 409)
          const batch = preview(company, data, actor)
          check(!batch.counts.오류, '오류 행을 수정한 뒤 다시 검토하세요.')
          company = batch.company
          company.logs.push({
            action: 'import',
            count: batch.counts.신규 + batch.counts.수정,
            counts: batch.counts,
            ...stamp(actor),
          })
          db.prepare('DELETE FROM previews WHERE token=?').run(token)
          break
        }
        case 'member':
        case 'invite':
        case 'revoke':
          manage(company, action, input, actor, replay(company).people)
          break
        case 'department':
          department(company, input, actor)
          break
        case 'hire':
          hire(company, input, actor)
          break
        case 'profile':
          profile(employee(company, input.person), input)
          break
        case 'appoint':
          appoint(company, input, actor)
          break
        case 'submit':
          submit(company, input, user)
          break
        case 'review':
          review(company, input, user)
          break
        default:
          check(false, '지원되지 않는 작업입니다.', 404)
      }
    }
    enforceAccess(company, replay(company).people)
    db.prepare('UPDATE companies SET version=version+1,body=? WHERE id=?').run(
      JSON.stringify(company),
      id,
    )
    return { version: version + 1 }
  }
  return {
    close: () => db.close(),
    execute(...args) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = run(...args)
        db.exec('COMMIT')
        return result
      } catch (err) {
        db.exec('ROLLBACK')
        // Keep the failure trace outside the transaction that discarded the changes.
        const [action, input, token] = args
        if (
          action === 'apply' &&
          typeof input?.company === 'string' &&
          token &&
          err.status !== 403 &&
          err.status !== 401
        ) {
          const staged = db
            .prepare(
              'SELECT p.body,s.actor FROM previews p JOIN sessions s ON p.token=s.token WHERE p.token=? AND p.company=?',
            )
            .get(token, input.company)
          if (staged) {
            const { ticket, counts } = JSON.parse(staged.body)
            if (ticket === input.ticket) {
              const log = { action: 'failed', count: 0, counts, ...stamp(staged.actor) }
              db.prepare(
                "UPDATE companies SET body=json_insert(body,'$.logs[#]',json(?)) WHERE id=?",
              ).run(JSON.stringify(log), input.company)
            }
          }
        }
        throw err
      }
    },
  }
}
