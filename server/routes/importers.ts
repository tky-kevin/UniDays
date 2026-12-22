// 匯入器清單 API（I3 R6）：`GET /api/importers` 回傳 AIS 等插件的可用性與原因。
import type { QueryFn, Route } from '../app.js'
import { makeMeta, ok } from '../http/envelope.js'
import type { AisSyncService } from '../ais/sync.js'
import { createAisImporter } from '../importers/ais.js'
import { ImporterRegistry } from '../importers/registry.js'

export interface ImporterRouteOptions {
  service: Pick<AisSyncService, 'start' | 'complete'>
  aisConfigured: boolean
}

export function createImporterRoutes({ service, aisConfigured }: ImporterRouteOptions): Route[] {
  const registry = new ImporterRegistry()
  registry.register(createAisImporter({ service, configured: aisConfigured }))
  return [
    {
      method: 'GET',
      path: '/api/importers',
      handler: (ctx) => ({ status: 200, body: ok({ importers: registry.list() }, makeMeta(ctx.requestId)) }),
    },
  ]
}
