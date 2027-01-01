import React, { useState } from 'react'
import { Btn, Notice, Table, Tag, time, who } from './ui.jsx'

export function Batch({ view, run, save, request, today }) {
  const [mode, set] = useState('신규'),
    [since, date] = useState(today),
    [batch, show] = useState(null),
    [errors, only] = useState(false)
  const sample = {
    number: '0001',
    name: '김하늘',
    day: '2024-03-04',
    code: view.org[0]?.code || 'SALES',
    employment: '정규직',
    status: '근무 중',
  }
  const template = (format) =>
    run(async () => {
      const { write } = await import('./files.js')
      await write([sample], format, '직원_' + mode + '_양식')
    })
  function upload(file) {
    show(null)
    only(false)
    run(async () => {
      const { read } = await import('./files.js')
      const rows = await read(file)
      show({ ...(await request('preview', { rows, mode, since })), version: view.version })
    })
  }
  const valid = batch && batch.version === view.version
  return (
    <>
      <section className="panel">
        <h2>인사 자료 가져오기</h2>
        <p>
          신규·최초 이전은 사번, 이름, 입사일, 부서 코드가 필수입니다. 날짜는 YYYY-MM-DD, 사번은 텍스트로
          입력하세요. 수정 시 빈칸은 기존 값을 유지하며 발령에는 적용일이 필요합니다.
        </p>
        <p>
          재직 상태는 근무 중, 휴직, 퇴사 중 선택하세요. 신규는 근무 중, 최초 이전은 근무 중과 휴직만
          가능합니다. 양식의 예시 행은 교체하세요.
        </p>
        <div className="controls row">
          <label>
            처리 방식
            <select
              value={mode}
              onChange={(e) => {
                set(e.target.value)
                show(null)
              }}
            >
              <option>신규</option>
              <option>수정</option>
              <option value="이전">최초 이전</option>
            </select>
          </label>
          {mode === '이전' && (
            <label>
              명단 기준일
              <input
                type="date"
                max={today}
                value={since}
                onChange={(e) => {
                  date(e.target.value)
                  show(null)
                }}
              />
            </label>
          )}
          <Btn onClick={() => template('xlsx')}>Excel 양식</Btn>
          <Btn onClick={() => template('csv')}>CSV 양식</Btn>
          <ui5-file-uploader
            accept=".xlsx,.csv"
            accessible-name="파일 선택"
            onchange={(e) => {
              const file = e.target.files?.[0]
              if (file) {
                e.target.value = ''
                upload(file)
              }
            }}
          >
            <ui5-button design="Emphasized">파일 선택 및 검토</ui5-button>
          </ui5-file-uploader>
        </div>
        <p>UTF-8 CSV 또는 XLSX · 최대 500행, 2MB</p>
      </section>
      {valid && (
        <section className="panel">
          <div className="row between">
            <h2>검토 결과 · 전체 {batch.results.length}건</h2>
            <label>
              <input type="checkbox" checked={errors} onChange={(e) => only(e.target.checked)} /> 오류만
              보기
            </label>
          </div>
          <p>
            {Object.entries(batch.counts)
              .map(([k, v]) => k + ' ' + v + '건')
              .join(' · ')}
          </p>
          {!!batch.counts.오류 && (
            <Notice error message="오류 행이 있어 적용할 수 없습니다. 수정 후 파일을 다시 선택하세요." />
          )}
          <Table
            title="파일 검토"
            headers={['원본 행', '사번', '구분', '상세']}
            rows={batch.results
              .filter((r) => !errors || r.type === '오류')
              .map((r) => [r.line, r.number, <Tag value={r.type} />, r.detail])}
          />
          <footer>
            <button
              onClick={() =>
                run(async () => {
                  await request('cancel')
                  show(null)
                })
              }
            >
              취소
            </button>
            <button
              className="primary"
              disabled={!!batch.counts.오류}
              onClick={() => save('apply', { ticket: batch.ticket }, '검토한 자료를 반영했습니다.')}
            >
              검토한 {batch.counts.신규 + batch.counts.수정}건 적용
            </button>
          </footer>
        </section>
      )}
      <section className="panel list">
        <div className="toolbar">
          <h2>처리 내역</h2>
        </div>
        <Table
          title="자료 처리 내역"
          headers={['작업', '처리자', '처리 시각', '결과', '분류']}
          rows={view.logs
            .slice()
            .reverse()
            .map((l) => [
              l.action === 'export' ? '내보내기' : '가져오기',
              who(l.actor),
              time(l.recorded),
              (l.action === 'failed' ? '실패 · ' : '') + l.count + '건',
              l.counts &&
                Object.entries(l.counts)
                  .map(([k, v]) => k + ' ' + v)
                  .join(' · '),
            ])}
        />
      </section>
    </>
  )
}
