import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import { BlobsServer } from '@netlify/blobs/server'
import { session, authenticate } from '../server/access.ts'
import { handle } from '../server/handler.ts'
import { adapter } from '../server/store.ts'
import { initialBoard } from '../src/publicReplies.ts'
import { blank } from '../src/model.ts'
const origin = 'https://example.test'
const draft = { ...blank, title: '공유 검사', question: '확인용', mail: '팀원 회신' }
async function environment(t) {
  const directory = await mkdtemp(join(tmpdir(), 'talkio-'))
  const svc = new BlobsServer({ directory, logger: () => {} })
  const { port } = await svc.start()
  t.after(async () => {
    await svc.stop()
    await rm(directory, { recursive: true, force: true })
  })
  const store = (name) =>
    getStore({
      name,
      siteID: 'local',
      token: 'test',
      apiURL: 'http://127.0.0.1:' + port,
      consistency: 'strong',
    })
  const access = () => store('session')
  const db = () => adapter(store('board'))
  const activation = randomBytes(32).toString('base64url')
  const verifier = createHash('sha256').update(activation).digest('hex')
  const password = randomBytes(25).toString('base64url')
  function make(cookie, action, from = origin) {
    return new Request(origin + '/portal', {
      headers: { cookie, origin: from, 'content-type': 'application/json' },
      method: action ? 'POST' : 'GET',
      body: action ? JSON.stringify(action) : undefined,
    })
  }
  const login = (action, cookie = '', from) =>
    session(make(cookie, action, from), access, '192.0.2.1', verifier)
  const board = (cookie, action, from) => {
    const req = make(cookie, action, from)
    return handle(req, () => authenticate(req, access), db, initialBoard)
  }
  const setup = { op: 'setup', password, activation }
  return { board, login, setup, db, access, password }
}
function cookie(r) {
  assert.equal(r.status, 200)
  const header = r.headers.get('set-cookie')
  for (const s of ['; Secure', '; HttpOnly', '; SameSite=Strict', '; Path=/', 'Max-Age=2592000'])
    assert.ok(header.includes(s))
  return header.split(';')[0]
}
test('two independent signed-in browsers refresh after add, edit and delete, including removal of all seed rows', async (t) => {
  const { board, login, setup, password, db } = await environment(t)
  assert.equal((await board('')).status, 401)
  assert.equal((await board('', { kind: 'create', draft })).status, 401)
  assert.equal((await login()).status, 200)
  const a = cookie(await login(setup))
  const b = cookie(await login({ op: 'login', password }))
  assert.notEqual(a, b)
  const list = async (c) => (await (await board(c)).json()).rows
  assert.equal((await list(a)).length, 18)
  assert.equal((await list(b)).length, 18)
  assert.equal((await board(a, { kind: 'create', draft })).status, 200)
  const entries = await list(b)
  assert.equal(entries.length, 19)
  const { id, rev } = entries[0]
  assert.equal(entries[0].title, draft.title)
  assert.equal(
    (await board(b, { kind: 'edit', id, rev, draft: { ...draft, title: '업데이트' } })).status,
    200,
  )
  assert.equal((await list(a))[0].title, '업데이트')
  assert.equal((await board(a, { kind: 'delete', id, rev })).status, 409)
  assert.equal((await board(a, { kind: 'edit', id, rev, draft })).status, 409)
  assert.equal((await board(b, { kind: 'delete', id, rev: rev + 1 })).status, 200)
  assert.equal((await list(a)).length, 18)
  assert.equal((await board(a, { kind: 'edit', id, rev, draft })).status, 409)
  assert.equal((await board(b, { kind: 'delete', id, rev: rev + 1 })).status, 409)
  for (const row of await list(a))
    assert.equal((await board(b, { kind: 'delete', id: row.id, rev: row.rev })).status, 200)
  assert.equal((await list(a)).length, 0)
  assert.equal((await db().read()).data.rows.length, 0)
  const concurrent = await Promise.all([
    board(a, { kind: 'create', draft }),
    board(b, { kind: 'create', draft: { ...draft, title: '동시에 추가' } }),
  ])
  for (const r of concurrent) assert.equal(r.status, 200)
  assert.equal((await list(a)).length, 2)
  assert.deepEqual(await list(a), await list(b))
})
test('one-use provisioning, origin checks, no plaintext password, revocation, expiry and separate cookies', async (t) => {
  const { board, login, setup, password, access } = await environment(t)
  assert.equal((await login({ ...setup, activation: 'x'.repeat(43) })).status, 403)
  assert.equal((await login({ ...setup, password: 'short' })).status, 400)
  assert.equal((await login(setup, '', 'https://invalid.test')).status, 403)
  const a = cookie(await login(setup))
  assert.equal((await login({ ...setup, password: password + '2' })).status, 409)
  assert.equal((await login({ op: 'login', password: password + '3' })).status, 401)
  const b = cookie(await login({ op: 'login', password }))
  assert.equal(
    JSON.stringify(await access().get('account', { type: 'json' })).includes(password),
    false,
  )
  assert.equal((await board(a, { kind: 'create', draft }, 'https://invalid.test')).status, 403)
  assert.equal((await board(a + 'x')).status, 401)
  assert.equal((await login({ op: 'logout' }, a)).status, 200)
  assert.equal((await board(a)).status, 401)
  assert.equal((await board(b)).status, 200)
  const devices = await access().get('devices', { type: 'json' })
  devices[0].expires = 0
  await access().setJSON('devices', devices)
  assert.equal((await board(b)).status, 401)
})
test('login attempt rate is bounded even before setup', async (t) => {
  const { login } = await environment(t)
  for (let count = 0; count < 10; count++)
    assert.equal((await login({ op: 'login', password: 'x' })).status, 401)
  assert.equal((await login({ op: 'login', password: 'x' })).status, 429)
})
