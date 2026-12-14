import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { getStore } from '@netlify/blobs'
import { Problem } from '../src/model.ts'
import { response, checkPost } from './handler.ts'

type Store = ReturnType<typeof getStore>
type Account = { salt: string; verifier: string }
type Device = { digest: string; id: string; expires: number }
const ttl = 30 * 86400
const sessionCookie = '__Host-talkio_board'
const cookieSettings = '; Path=/; HttpOnly; Secure; SameSite=Strict'
const hash = (v: string) => createHash('sha256').update(v).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const equals = (a: string, b: string) => {
  const left = Buffer.from(a),
    right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
function derive(password: string, salt: string) {
  return new Promise<string>((resolve, reject) =>
    scrypt(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key.toString('hex')),
    ),
  )
}
function current(req: Request) {
  const part = (req.headers.get('cookie') || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(sessionCookie + '='))
  const raw = part?.slice(sessionCookie.length + 1)
  return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? hash(raw) : ''
}

export async function authenticate(req: Request, open: () => Store) {
  const digest = current(req)
  if (!digest) return null
  const devices = (await open().get('devices', { type: 'json' })) as Device[] | null
  const active = devices?.find((d) => d.digest === digest && d.expires > Date.now())
  return active ? { id: active.id } : null
}

// Use conditional updates so a concurrent sign-in cannot restore a revoked session.
async function updateDevices(store: Store, previous: string, device?: Device) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const state = await store.getWithMetadata('devices', { type: 'json' })
    const list = ((state?.data ?? []) as Device[]).filter(
      (d) => d.expires > Date.now() && d.digest !== previous,
    )
    if (device) list.push(device)
    const result = await store.setJSON(
      'devices',
      list.slice(-100),
      state ? { onlyIfMatch: state.etag } : { onlyIfNew: true },
    )
    if (result.modified) return
  }
  throw new Problem('로그인 요청이 겹쳤습니다. 다시 시도해 주세요.', 409)
}

async function limit(store: Store, ip: string) {
  const now = Date.now()
  const client = hash(ip || 'unknown')
  const key = 'attempts/' + client.slice(0, 2)
  for (let tries = 0; tries < 4; tries++) {
    const entry = await store.getWithMetadata(key, { type: 'json' })
    const recent = ((entry?.data ?? []) as { key: string; until: number }[]).filter(
      (a) => a.until > now,
    )
    if (recent.filter((a) => a.key === client).length >= 10 || recent.length >= 1000) break
    recent.push({ key: client, until: now + 60000 })
    const write = await store.setJSON(
      key,
      recent,
      entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true },
    )
    if (write.modified) return
  }
  throw new Problem('로그인 요청이 많습니다. 1분 후 다시 시도해 주세요.', 429)
}

export async function session(req: Request, open: () => Store, ip: string, setupDigest: string) {
  try {
    if (req.method === 'GET') {
      const configured = !!(await open().get('account', { type: 'json' }))
      return response({ configured, canSetup: !configured && /^[a-f0-9]{64}$/.test(setupDigest) })
    }
    checkPost(req)
    const text = await req.text()
    if (text.length > 2048) throw new Problem('요청이 너무 깁니다.', 413)
    let input
    try {
      input = JSON.parse(text)
    } catch {
      throw new Problem('요청 형식을 확인해 주세요.')
    }
    const store = open()
    if (input?.op === 'logout') {
      const digest = current(req)
      if (digest) await updateDevices(store, digest)
      const result = response({ ok: true })
      result.headers.set('Set-Cookie', sessionCookie + '=; Max-Age=0' + cookieSettings)
      return result
    }
    if (input?.op !== 'login' && input?.op !== 'setup')
      throw new Problem('지원하지 않는 요청입니다.')
    const password = input.password
    if (typeof password !== 'string' || !password.trim() || password.length > 128)
      throw new Problem('비밀번호를 확인해 주세요.')
    await limit(store, ip)
    const account = (await store.get('account', { type: 'json' })) as Account | null
    if (input.op === 'setup') {
      if (account)
        throw new Problem('공용 비밀번호가 이미 설정되어 있습니다. 로그인해 주세요.', 409)
      if (
        typeof input.activation !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.activation) ||
        !equals(hash(input.activation), setupDigest)
      )
        throw new Problem('관리자용 최초 설정 파일을 확인해 주세요.', 403)
      if (password.trim().length < 12)
        throw new Problem('공용 비밀번호를 12자 이상으로 설정해 주세요.')
      const salt = token()
      const verifier = await derive(password, salt)
      if (!(await store.setJSON('account', { salt, verifier }, { onlyIfNew: true })).modified)
        throw new Problem('이미 설정되었습니다. 로그인해 주세요.', 409)
    } else {
      if (!account || !equals(await derive(password, account.salt), account.verifier))
        throw new Problem('공용 비밀번호를 확인해 주세요.', 401)
    }
    const raw = token()
    await updateDevices(store, current(req), {
      digest: hash(raw),
      id: randomBytes(16).toString('hex'),
      expires: Date.now() + ttl * 1000,
    })
    const result = response({ ok: true })
    result.headers.set(
      'Set-Cookie',
      sessionCookie + '=' + raw + '; Max-Age=' + ttl + cookieSettings,
    )
    return result
  } catch (e) {
    if (e instanceof Problem) return response({ error: e.message }, e.status)
    return response(
      { error: '인증 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' },
      503,
    )
  }
}
