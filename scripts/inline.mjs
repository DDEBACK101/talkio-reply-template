import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync('dist-preview/' + path, 'utf8')
const rows = process.env.PREVIEW_JSON
  ? JSON.parse(readFileSync(process.env.PREVIEW_JSON, 'utf8')).rows
  : []
const data = JSON.stringify({ rows }).replaceAll('<', '\\u003c')
const html = read('index.html')
  .replace(
    /<link rel="stylesheet"[^>]+href="\/([^"]+)"[^>]*>/,
    (_, file) => '<style>' + read(file) + '</style>',
  )
  .replace(
    /<script[^>]+src="\/([^"]+)"[^>]*><\/script>/,
    (_, file) =>
      '<script type="application/json" id="seed">' +
      data +
      '</script><script type="module">' +
      read(file).replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
if (!html.includes('id="seed"') || !html.includes('<style>'))
  throw Error('Missing script or stylesheet')
writeFileSync('dist-preview/Talkio_Board.html', html)
