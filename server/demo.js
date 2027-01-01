import { appoint, createCompany, department, hire } from './history.js'

export function gaon() {
  const company = createCompany('가온', '2021-01-01')
  const [sales, ops] = ['영업부', '운영부'].map((name, i) =>
    department(company, { name, code: i ? 'OPS' : 'SALES', day: company.since }, 'hr'),
  )
  const names =
    '김하늘 강지훈 고은채 권민준 김다은 김서연 남지수 류진우 문서현 박도윤 신예진 오현우 윤서아 이민준 이채원 임지후 장다인 전수빈 정하준 차유나 최서준 한유림 홍지호 김시우 박정민 서지안 안지민 이예은 장현수 정민서 배지호'.split(
      ' ',
    )
  const ids = names.map((name, i) =>
    hire(
      company,
      {
        name,
        number: String(i + 1).padStart(4, '0'),
        dept: i < 12 ? sales : ops,
        day: i === 30 ? '2026-04-15' : i === 0 ? '2024-03-04' : `${2021 + (i % 5)}-0${(i % 9) + 1}-12`,
        job: (i < 12
          ? ['영업 기획', '고객 관리', '국내 영업']
          : ['서비스 운영', '데이터 분석', '운영 기획'])[i % 3],
        rank: ['대리', '과장', '사원', '차장'][i % 4],
        employment: i % 7 === 4 ? '계약직' : '정규직',
        contact: `02-555-${1201 + i}`,
      },
      'hr',
    ),
  )
  appoint(company, { person: ids[0], day: '2026-04-10', kind: '부서 이동', dept: ops }, 'hr')
  appoint(company, { person: ids[1], day: '2026-04-12', kind: '퇴사' }, 'hr')
  appoint(company, { person: ids[12], day: '2026-04-22', kind: '휴직' }, 'hr')
  return company
}
