import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'detail'
export const ENTITY = '碎部点记'
export const NAME = '碎部点记'
export const OPERATION_TERM = "记录碎部"
export const FIELDS = ["点号", "地物名称", "连接关系", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["点号", "地物名称", "连接关系"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录碎部": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

/** 按地物名称分组碎部点 */
export function detailByFeature(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const d of listRows('detail')) {
    const feature = String(d['地物名称'])
    if (!map.has(feature)) map.set(feature, [])
    map.get(feature)!.push(d)
  }
  return map
}

/** 碎部点关联的外业草图 */
export function detailLinkedSketches(detailId: number): EntryRow[] {
  const detail = listRows('detail').find(r => Number(r.id) === detailId)
  if (!detail) return []
  const sketches = listRows('sketch')
  return sketches.filter(s =>
    String(detail['连接关系']).includes(String(s['图幅编号']))
  )
}

/** 地物类型统计 */
export function featureCounts(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const d of listRows('detail')) {
    const f = String(d['地物名称'])
    counts[f] = (counts[f] || 0) + 1
  }
  return counts
}

/** 碎部点与草图关联率 */
export function detailSketchLinkRate(): { linked: number; unlinked: number } {
  const details = listRows('detail')
  const sketches = listRows('sketch')
  let linked = 0, unlinked = 0
  for (const d of details) {
    const found = sketches.some(s =>
      String(d['连接关系']).includes(String(s['图幅编号']))
    )
    if (found) linked++
    else unlinked++
  }
  return { linked, unlinked }
}