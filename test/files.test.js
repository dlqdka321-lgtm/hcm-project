import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read, serialize } from '../web/files.js'
import { service } from '../server/service.js'

for (const format of ['csv', 'xlsx'])
  test(format + ' 내보내기 → 다시 읽기, 사번, 날짜, 한글 및 따옴표 보존', async (t) => {
    const db = service()
    t.after(() => db.close())
    const { token } = db.execute('login', { account: 'hr' })
    const company = db.execute('session', {}, token).active.id
    const query = { company, day: '2026-04-09', version: 1, filters: { query: '김하늘' } }
    const { records } = db.execute('export', query, token)
    assert.equal(records.length, 1)
    records[0].skills = '한글, "문서"\n분석'
    const file = new File([await serialize(records, format)], '직원.' + format)
    const [row] = await read(file)
    assert.equal(row.number, '0001')
    assert.equal(row.name, '김하늘')
    assert.equal(row.day, '2024-03-04')
    assert.equal(row.code, 'SALES')
    assert.equal(row.skills, records[0].skills)
  })

test('파일의 첫 행 검증 및 CSV 수식 해석 방지', async () => {
  await assert.rejects(read(new File(['사번,사번\n1,2'], '오류.csv')), /중복/)
  const csv = await serialize([{ number: '002', name: '=1+2' }], 'csv')
  assert.match(await csv.text(), /"'=1\+2"/)
})
