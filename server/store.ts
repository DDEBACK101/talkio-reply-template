import { getStore } from '@netlify/blobs'
import type { State } from '../src/model.ts'
export function adapter(db: ReturnType<typeof getStore>) {
  return {
    async read() {
      const item = await db.getWithMetadata('team', { type: 'json' })
      if (!item) return null
      if (!item.etag) throw new Error('Missing ETag')
      return { data: item.data, etag: item.etag }
    },
    async save(data: State, etag?: string) {
      const result = await db.setJSON(
        'team',
        data,
        etag ? { onlyIfMatch: etag } : { onlyIfNew: true },
      )
      return result.modified
    },
  }
}
