import { check, date, replay } from './history.js'

export function report(company, start, end, dept = '', subtree = false) {
  check(date(start) <= date(end), '시작일이 종료일보다 늦습니다.')
  const belongs = (path) =>
    path.length > 0 && (!dept || (subtree ? path.includes(dept) : path[0] === dept))
  const members = (snapshot) => snapshot.people.filter((p) => belongs(p.path))
  const latest = replay(company, end)
  const org = company.departments.map((d) => ({ id: d.id, name: d.versions.at(-1).name, code: d.code }))
  check(!dept || org.some((d) => d.id === dept), '부서를 확인하세요.')
  const result = { org, since: company.since, start, end, dept, subtree }
  if (end < company.since) return result
  result.final = members(latest)
  result.leave = result.final.filter((p) => p.status === '휴직')
  result.tenure = [[], [], [], []]
  for (const p of result.final) {
    const years =
      Number(end.slice(0, 4)) - Number(p.hired.slice(0, 4)) - (end.slice(5) < p.hired.slice(5) ? 1 : 0)
    result.tenure[years < 1 ? 0 : years < 3 ? 1 : years < 5 ? 2 : 3].push(p)
  }
  result.trend = []
  for (let i = 5; i >= 0; i--) {
    const month = new Date(end)
    month.setUTCMonth(month.getUTCMonth() - i + 1, 0)
    const day = month.toISOString().slice(0, 10)
    if (day > end) continue
    const rows = day < company.since ? null : members(replay(company, day))
    result.trend.push({
      day,
      count: rows?.length,
      leave: rows?.filter((p) => p.status === '휴직').length,
    })
  }
  if (start < company.since) return result
  result.initial = members(replay(company, start))
  result.incoming = []
  result.outgoing = []
  for (const event of latest.flows) {
    if (event.day <= start) continue
    const from = belongs(event.from),
      to = belongs(event.to)
    if (from === to) continue
    const label = event.kind === '부서 이동' ? (to ? '전입' : '전출') : event.kind
    result[to ? 'incoming' : 'outgoing'].push({ ...event, label })
  }
  const previous = new Date(end),
    last = new Date(end)
  previous.setUTCDate(0)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  if (!dept && previous.toISOString().startsWith(start) && last.toISOString().startsWith(end)) {
    const denom = (result.initial.length + result.final.length) / 2
    const rate = (list) => (denom ? ((list.length * 100) / denom).toFixed(2) + '%' : '산정 불가')
    result.rates = [rate(result.incoming), rate(result.outgoing)]
  }
  return result
}
