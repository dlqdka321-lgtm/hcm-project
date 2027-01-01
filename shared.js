export const columns = {
  number: '사번',
  name: '이름',
  day: '입사일',
  code: '부서 코드',
  rank: '직급',
  employment: '고용 형태',
  status: '재직 상태',
  effective: '적용일',
  job: '직무',
  contact: '업무 연락처',
  career: '경력',
  education: '학력',
  licenses: '자격',
  skills: '보유 기술',
}

export function filterPeople(
  people,
  { query = '', dept = '', status = '', employment = '', subtree = false },
) {
  return people.filter(
    (p) =>
      (!query || [p.name, p.number].some((v) => v.toLowerCase().includes(query.trim().toLowerCase()))) &&
      (!dept || (subtree ? p.path.includes(dept) : p.dept === dept)) &&
      (status === '전체' || (status ? p.status === status : !p.exit)) &&
      (!employment || p.employment === employment),
  )
}

export const accounts = [
  ['hr', '이서진', '가온 · 인사 담당자 겸 관리자'],
  ['nara', '정유진', '나래 · 인사 담당자 겸 관리자'],
  ['staff', '김하늘', '가온 · 일반 직원'],
  ['admin', '박민재', '가온 · 회사 관리자'],
  ['guest', '최예린', '신규 계정 · 초대 수락 및 회사 개설'],
]
