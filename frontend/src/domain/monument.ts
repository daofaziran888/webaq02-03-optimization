import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'monument'
export const ENTITY = '标石记录'
export const NAME = '标石记录'
export const OPERATION_TERM = "记录标石"
export const FIELDS = ["点号", "标石类型", "埋设日期", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["点号", "标石类型", "埋设日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录标石": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 标石类型统计 */
export function monumentTypeStats(): Record<string, number> {
  const stats: Record<string, number> = {}
  for (const m of listRows('monument')) {
    const mtype = String(m['标石类型'])
    stats[mtype] = (stats[mtype] || 0) + 1
  }
  return stats
}

/** 标石与控制点的匹配 */
export function monumentControlMatched(): { matched: number; unmatched: number } {
  const monuments = listRows('monument')
  const controls = listRows('control')
  const controlPts = new Set(controls.map(c => String(c['点号'])))
  let matched = 0, unmatched = 0
  for (const m of monuments) {
    if (controlPts.has(String(m['点号']))) matched++
    else unmatched++
  }
  return { matched, unmatched }
}

/** 按埋设日期范围筛选标石 */
export function monumentByDateRange(start: string, end: string): EntryRow[] {
  return listRows('monument').filter(m => {
    const date = String(m['埋设日期'])
    return date >= start && date <= end
  })
}

/** 标石关联的控制点坐标 */
export function monumentControlCoords(pointNo: string): { x: number; y: number } | null {
  const control = listRows('control').find(c => String(c['点号']) === pointNo)
  if (!control) return null
  const x = parseFloat(String(control['X坐标']))
  const y = parseFloat(String(control['Y坐标']))
  if (isNaN(x) || isNaN(y)) return null
  return { x, y }
}