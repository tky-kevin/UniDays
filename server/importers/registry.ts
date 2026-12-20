import { ImporterError } from './types.js'
import type { ImporterDescription, ImporterId, ImporterPlugin } from './types.js'

/** 匯入器註冊表：所有可用來源都從這裡查，停用某個插件不影響其他插件。 */
export class ImporterRegistry {
  private readonly plugins = new Map<ImporterId, ImporterPlugin>()

  register(plugin: ImporterPlugin): void {
    const id = plugin.describe().id
    if (this.plugins.has(id)) {
      throw new ImporterError('IMPORTER_UNAVAILABLE', id, `匯入器已註冊：${id}`)
    }
    this.plugins.set(id, plugin)
  }

  list(): ImporterDescription[] {
    return [...this.plugins.values()].map((plugin) => plugin.describe())
  }

  available(): ImporterDescription[] {
    return this.list().filter((description) => description.available)
  }

  get(id: ImporterId): ImporterPlugin {
    const plugin = this.plugins.get(id)
    if (!plugin) throw new ImporterError('IMPORTER_NOT_FOUND', id, `找不到匯入器：${id}`)
    return plugin
  }

  /** 取得可用的插件；停用或未設定時回 503 可用錯誤，而不是讓整個流程壞掉。 */
  requireAvailable(id: ImporterId): ImporterPlugin {
    const plugin = this.get(id)
    const description = plugin.describe()
    if (!description.available) {
      throw new ImporterError(
        'IMPORTER_UNAVAILABLE',
        id,
        description.unavailableReason ?? `匯入器目前不可用：${id}`,
      )
    }
    return plugin
  }
}
