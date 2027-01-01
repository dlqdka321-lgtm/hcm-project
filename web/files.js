import ExcelJS from 'exceljs'
import { parse } from 'csv-parse/browser/esm/sync'
import { columns } from '../shared.js'

function invalid(message) {
  throw Object.assign(new Error(message), { status: 422 })
}

export async function read(file) {
  if (!file || file.size > 2 * 1024 * 1024) invalid('2MB 이하의 파일을 선택하세요.')
  let matrix = []
  try {
    if (/\.csv$/i.test(file.name)) matrix = parse(await file.text(), { bom: true })
    else if (/\.xlsx$/i.test(file.name)) {
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(await file.arrayBuffer())
      const sheet = workbook.worksheets[0]
      if (sheet.rowCount > 501) invalid('최대 500행까지 가능합니다.')
      const width = sheet.getRow(1).cellCount
      for (let i = 1; i <= sheet.rowCount; i++) {
        const row = sheet.getRow(i)
        if (row.cellCount > width) invalid(i + '행의 열 개수를 확인하세요.')
        matrix.push(
          Array.from({ length: width }, (_, j) => {
            const cell = row.getCell(j + 1)
            if (cell.formula) invalid(i + '행의 수식을 값으로 바꿔 주세요.')
            return cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text
          }),
        )
      }
    } else invalid('XLSX 또는 UTF-8 CSV 파일을 선택하세요.')
  } catch (e) {
    if (e.status) throw e
    invalid('파일을 읽을 수 없습니다. 양식과 인코딩을 확인하세요.')
  }
  const headers = matrix.shift() || []
  const keys = headers.map((h) => Object.keys(columns).find((k) => columns[k] === h.trim()))
  if (keys.includes(undefined) || !keys.includes('number') || new Set(keys).size !== keys.length)
    invalid('첫 행의 열 이름과 중복 여부를 확인하세요.')
  return matrix.map((row) => Object.fromEntries(keys.map((k, i) => [k, row[i] || ''])))
}
export async function serialize(records, format) {
  const matrix = [
    Object.values(columns),
    ...records.map((p) => Object.keys(columns).map((k) => p[k] || '')),
  ]
  let blob
  if (format === 'csv') {
    const text = matrix
      .map((row) =>
        row
          .map((v) => '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"')
          .join(','),
      )
      .join('\r\n')
    blob = new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' })
  } else {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('직원', { views: [{ state: 'frozen', ySplit: 1 }] })
    sheet.addRows(matrix)
    sheet.columns.forEach((c) => {
      c.width = 20
      c.numFmt = '@'
    })
    sheet.getRow(1).font = { bold: true }
    blob = new Blob([await workbook.xlsx.writeBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  }
  return blob
}

export async function write(records, format, name) {
  const blob = await serialize(records, format)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name + '.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
