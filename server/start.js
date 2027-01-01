import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { service } from './service.js'
import { check, Problem } from './history.js'

mkdirSync('data', { recursive: true })
const app = service('data/hris.sqlite')
const port = Number(process.env.PORT || 4174)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  try {
    check(
      ['localhost', '127.0.0.1'].some((h) => req.headers.host === h + ':' + port),
      '허용되지 않은 주소입니다.',
      403,
    )
    if (req.method === 'POST' && /^\/api\/[a-z]+$/.test(req.url)) {
      check(
        req.headers['content-type'] === 'application/json' &&
          (!req.headers.origin || req.headers.origin === 'http://' + req.headers.host),
        '요청을 확인하세요.',
        403,
      )
      let size = 0
      const chunks = []
      for await (const chunk of req) {
        size += chunk.length
        check(size <= 2 * 1024 * 1024, '파일 용량을 줄여 주세요.', 413)
        chunks.push(chunk)
      }
      let input
      try {
        input = JSON.parse(Buffer.concat(chunks).toString())
      } catch {
        throw new Problem('잘못된 입력입니다.', 400)
      }
      const data = app.execute(
        req.url.slice(5),
        input,
        req.headers.authorization?.replace(/^Bearer /, ''),
      )
      res.end(JSON.stringify(data))
    } else {
      const path = req.url.split('?')[0]
      check(
        req.method === 'GET' && (path === '/' || /^\/assets\/[\w.-]+$/.test(path)),
        '페이지를 찾을 수 없습니다.',
        404,
      )
      const file = path === '/' ? 'dist/index.html' : 'dist' + path
      const body = readFileSync(file)
      res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
      res.end(body)
    }
  } catch (e) {
    res.statusCode = e.status || (e.code === 'ENOENT' ? 404 : 500)
    if (res.statusCode === 500) console.error(e)
    res.end(JSON.stringify({ message: e.status ? e.message : '요청을 처리할 수 없습니다.' }))
  }
}).listen(port, '127.0.0.1', () => console.log('HRIS  http://127.0.0.1:' + port))
