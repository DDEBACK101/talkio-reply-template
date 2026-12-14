import { session } from '../../server/access.ts'
import { storage, type Deployment } from '../../server/storage.ts'

// Only a SHA-256 fingerprint of the random, single-use enrollment file is supplied at deployment.
const deploymentDigest = ''
export default async (req: Request, ctx: Deployment) =>
  session(
    req,
    () => storage(ctx, 'access'),
    ctx.ip,
    process.env.TALKIO_SETUP_SHA256 || deploymentDigest,
  )
