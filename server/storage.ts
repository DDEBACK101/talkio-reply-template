import { getStore } from '@netlify/blobs'

export type Deployment = { deploy: { id: string; context: string }; ip: string }

export function storage(ctx: Deployment, kind: 'board' | 'access') {
  if (!ctx.deploy?.context || !ctx.deploy.id) throw new Error('Missing deploy context')
  const prefix = ctx.deploy.context === 'production' ? 'support' : 'test-' + ctx.deploy.id
  return getStore({
    name: prefix + '-' + kind + '-v1',
    consistency: 'strong',
    region: 'ap-southeast-1',
  })
}
