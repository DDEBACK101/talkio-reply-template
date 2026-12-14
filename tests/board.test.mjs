import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { getStore } from '@netlify/blobs'
import { BlobsServer } from '@netlify/blobs/server'
import { validate, blank, empty, change, matches, parseBackup, snapshot } from '../src/model.ts'
import { handle } from '../server/handler.ts'
import { adapter } from '../server/store.ts'
const sample = {
  ...blank,
  title: '테스트 1',
  question: '확인용 A',
  tags: '테스트, 키워드',
  sms: 'a\nb',
  mail: 'Hello',
}
const staff = { id: 'a', confirmedAt: '2026-01-01', roles: ['support'] }
const admin = { ...staff, id: 'b', roles: ['support-admin'] }
const origin = 'https://example.test'
function request(user, storage, action, ref = origin) {
  const options = action
    ? {
        method: 'POST',
        body: JSON.stringify(action),
        headers: { origin: ref, 'content-type': 'application/json' },
      }
    : {}
  return handle(
    new Request(origin + '/board', options),
    async () => user,
    () => storage,
  )
}
test('reject unauthenticated or unauthorized access before reading data', async () => {
  for (const [user, status] of [
    [null, 401],
    [{ ...staff, roles: [] }, 403],
    [{ ...staff, confirmedAt: null }, 403],
  ]) {
    const res = await request(user, null)
    assert.equal(res.status, status)
    assert.match(res.headers.get('cache-control'), /no-store/)
  }
  const res = await request(
    admin,
    null,
    { kind: 'create', draft: sample },
    'https://unrelated.test',
  )
  assert.equal(res.status, 403)
})
test('normalization, channel fallback and contact checks', () => {
  assert.equal(matches(sample, '테스트1 hello'), true)
  assert.equal(matches(sample, '키 워드'), true)
  assert.equal(validate({ ...sample, mail: '' }).preferred, 'sms')
  for (const question of ['', 'someone@example.test', '010-0000-0000', '비밀번호: x'])
    assert.throws(() => validate({ ...sample, question }))
  assert.throws(() => validate({ ...sample, sms: '', mail: '' }))
})
test('import checks all rows, retains order, removes duplicates and rejects invalid files', () => {
  const s = empty()
  const drafts = [sample, { ...sample, title: '2' }, sample]
  assert.throws(() => parseBackup({ rows: drafts }))
  assert.throws(() => change(s, 'a', true, { kind: 'import', drafts: [sample, {}] }))
  assert.equal(s.rows.length, 0)
  const batch = {
    kind: 'import',
    drafts: parseBackup({ format: 'talkio-board/1', rows: drafts.slice(0, 2) }),
  }
  assert.equal(change(s, 'a', true, batch), 2)
  assert.equal(change(s, 'a', true, batch), 0)
  assert.equal(s.rows[0].title, sample.title)
  assert.equal(s.rows.length, 2)
})
test('shared contents and personal stars/history do not cross accounts', () => {
  const s = empty()
  change(s, 'a', false, { kind: 'create', draft: sample })
  const { id, rev } = s.rows[0]
  change(s, 'a', false, { kind: 'star', value: true, id })
  change(s, 'a', false, { kind: 'copy', id })
  const other = snapshot(s, 'b', true, 'test')
  assert.deepEqual(other.history, [])
  assert.deepEqual(other.stars, [])
  assert.equal(other.rows[0].copies, 1)
  assert.deepEqual(snapshot(s, 'a', false, 'test').history, [id])
  change(s, 'b', true, { kind: 'delete', id, rev })
  assert.deepEqual(s.prefs.a, { stars: [], history: [] })
})
test('concurrent revision conflict, scoped permissions and retry on changed ETags', async () => {
  let saved = null,
    attempts = 0
  const store = {
    async read() {
      return structuredClone(saved)
    },
    async save(data) {
      if (++attempts === 1) return false
      saved = { data, etag: 'etag' }
      return true
    },
  }
  const create = await request(staff, store, { kind: 'create', draft: sample })
  assert.equal(create.status, 200)
  assert.equal(attempts, 2)
  const { id, rev } = (await create.json()).rows[0]
  assert.equal((await request(staff, store, { kind: 'import', drafts: [sample] })).status, 403)
  assert.equal((await request(staff, store, { kind: 'delete', id, rev })).status, 403)
  assert.equal(
    (await request(staff, store, { kind: 'edit', id, rev, draft: { ...sample, title: '2' } }))
      .status,
    200,
  )
  assert.equal((await request(admin, store, { kind: 'edit', id, rev, draft: sample })).status, 409)
  assert.equal((await request(admin, store, { kind: 'delete', id, rev })).status, 409)
  assert.equal((await request(admin, store, { kind: 'delete', id, rev: rev + 1 })).status, 200)
})
test('real Blobs SDK reads and writes via the local Netlify storage emulator', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'board-'))
  const svc = new BlobsServer({ directory, logger: () => {} })
  try {
    const { port } = await svc.start()
    const store = adapter(
      getStore({
        name: 'board',
        apiURL: 'http://127.0.0.1:' + port,
        siteID: 'test',
        token: 'test',
        consistency: 'strong',
      }),
    )
    const create = await request(admin, store, { kind: 'import', drafts: [sample] })
    assert.equal(create.status, 200)
    const { id } = (await create.json()).rows[0]
    const before = await store.read()
    const update = await request(staff, store, { kind: 'copy', id })
    assert.equal(update.status, 200)
    const read = await request(admin, store)
    assert.equal((await read.json()).rows[0].copies, 1)
    assert.equal(await store.save(before.data, before.etag), false)
    assert.equal(await store.save(before.data), false)
  } finally {
    await svc.stop()
    await rm(directory, { recursive: true, force: true })
  }
})

import { initialBoard } from '../src/publicReplies.ts'
test('the release has 18 public FAQs, 12 texts, and no template engine placeholders', () => {
  const initial = initialBoard()
  assert.equal(initial.rows.length, 18)
  assert.equal(initial.rows.filter((r) => r.sms).length, 12)
  assert.equal(new Set(initial.rows.map((r) => r.id)).size, 18)
  for (const row of initial.rows) {
    assert.equal(row.mail.length > 0, true)
    assert.doesNotMatch(JSON.stringify(row), /\{learnerName\}|\{details\}/)
  }
})
test('only fresh stores are populated with the approved seed and team edits stay separate', async () => {
  let saved
  const db = {
    async read() {
      return structuredClone(saved)
    },
    async save(data) {
      saved = { data, etag: 'v1' }
      return true
    },
  }
  const call = (action) =>
    handle(
      new Request(
        origin + '/board',
        action
          ? {
              method: 'POST',
              headers: { origin, 'content-type': 'application/json' },
              body: JSON.stringify(action),
            }
          : {},
      ),
      async () => admin,
      () => db,
      initialBoard,
    )
  const first = (await (await call()).json()).rows[0]
  const next = await call({ kind: 'delete', id: first.id, rev: first.rev })
  assert.equal(next.status, 200)
  assert.equal((await (await call()).json()).rows.length, 17)
  assert.equal(initialBoard().rows.length, 18)
  await call({ kind: 'create', draft: sample })
  assert.ok((await (await call()).json()).rows.some((r) => r.title === sample.title))
  assert.ok(!initialBoard().rows.some((r) => r.title === sample.title))
})
