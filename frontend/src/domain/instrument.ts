import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'instrument'
export const ENTITY = '仪器台账'
export const NAME = '仪器台账'
export const OPERATION_TERM = "登记仪器"
export const FIELDS = ["仪器编号", "检定日期", "精度等级", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["仪器编号", "检定日期", "精度等级"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记仪器": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按精度等级分组 */
export function instrumentsByPrecision(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const i of listRows('instrument')) {
    const level = String(i['精度等级'])
    if (!map.has(level)) map.set(level, [])
    map.get(level)!.push(i)
  }
  return map
}

/** 超出检定有效期的仪器（1年为周期） */
export function expiredInstruments(): EntryRow[] {
  const oneYearAgo = new Date()
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1)
  const cutoff = oneYearAgo.toISOString().slice(0, 10)
  return listRows('instrument').filter(i =>
    String(i['检定日期']) < cutoff
  )
}

/** 精度等级统计 */
export function precisionStats(): Record<string, number> {
  const stats: Record<string, number> = {}
  for (const i of listRows('instrument')) {
    const level = String(i['精度等级'])
    stats[level] = (stats[level] || 0) + 1
  }
  return stats
}