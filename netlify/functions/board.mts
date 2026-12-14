import { initialBoard } from '../../src/publicReplies.ts'
import { adapter } from '../../server/store.ts'
import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { handle } from '../../server/handler.ts'
export default async (req: Request, ctx: { deploy: { id: string; context: string } }) =>
  handle(
    req,
    getUser,
    () => {
      // A preview must never read or write production inquiries.
      const context = ctx.deploy.context
      if (!context) throw new Error('Missing deployment context')
      const name =
        context === 'production'
          ? 'support-board-v1'
          : 'support-preview-' + (ctx.deploy.id || 'dev')
      const db = getStore({ name, consistency: 'strong', region: 'ap-southeast-1' })
      return adapter(db)
    },
    initialBoard,
  )
