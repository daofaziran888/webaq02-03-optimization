import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'metadata'
export const ENTITY = '元数据录'
export const NAME = '元数据录'
export const OPERATION_TERM = "登记元数据"
export const FIELDS = ["项目编号", "采用基准", "比例尺", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["项目编号", "采用基准", "比例尺"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记元数据": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按采用基准分组 */
export function metadataByDatum(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const m of listRows('metadata')) {
    const datum = String(m['采用基准'])
    if (!map.has(datum)) map.set(datum, [])
    map.get(datum)!.push(m)
  }
  return map
}

/** 比例尺统计 */
export function scaleStats(): Record<string, number> {
  const stats: Record<string, number> = {}
  for (const m of listRows('metadata')) {
    const scale = String(m['比例尺'])
    stats[scale] = (stats[scale] || 0) + 1
  }
  return stats
}

/** 元数据关联的平差计算 */
export function metadataLinkedCalcs(projectId: string): EntryRow[] {
  return listRows('calc').filter(c =>
    String(c['项目编号']) === projectId
  )
}