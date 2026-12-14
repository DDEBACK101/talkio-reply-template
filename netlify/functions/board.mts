import { initialBoard } from '../../src/publicReplies.ts'
import { adapter } from '../../server/store.ts'
import { authenticate } from '../../server/access.ts'
import { storage, type Deployment } from '../../server/storage.ts'
import { handle } from '../../server/handler.ts'

export default async (req: Request, ctx: Deployment) =>
  handle(
    req,
    () => authenticate(req, () => storage(ctx, 'access')),
    () => adapter(storage(ctx, 'board')),
    initialBoard,
  )
