import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'gnss'
export const ENTITY = '卫星定位'
export const NAME = '卫星定位'
export const OPERATION_TERM = "记录定位"
export const FIELDS = ["点号", "卫星数量", "定位精度", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["点号", "卫星数量", "定位精度"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录定位": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 卫星数量/精度统计 */
export function gnssQualityStats(): {
  highPrecisionCount: number
  mediumPrecisionCount: number
  lowPrecisionCount: number
  avgSatellites: number
} {
  const rows = listRows('gnss')
  let high = 0, mid = 0, low = 0, satSum = 0
  for (const r of rows) {
    const sats = Number(r['卫星数量'])
    if (!isNaN(sats)) {
      satSum += sats
      if (sats >= 12) high++
      else if (sats >= 8) mid++
      else low++
    }
  }
  return {
    highPrecisionCount: high,
    mediumPrecisionCount: mid,
    lowPrecisionCount: low,
    avgSatellites: rows.length > 0 ? satSum / rows.length : 0,
  }
}

/** GNSS点号与控制点匹配检查 */
export function gnssControlMatchRate(): { matched: number; unmatched: number } {
  const gnssRecords = listRows('gnss')
  const controls = listRows('control')
  const controlPts = new Set(controls.map(c => String(c['点号'])))
  let matched = 0, unmatched = 0
  for (const g of gnssRecords) {
    if (controlPts.has(String(g['点号']))) matched++
    else unmatched++
  }
  return { matched, unmatched }
}

/** GNSS辅助平差：根据GNSS精度推荐平差方法 */
export function recommendAdjustmentMethod(pointNo: string): '严密平差' | '简易平差' | '不可用' {
  const gnss = listRows('gnss').find(r => String(r['点号']) === pointNo)
  if (!gnss) return '不可用'
  const sats = Number(gnss['卫星数量'])
  if (sats >= 12) return '严密平差'
  if (sats >= 8) return '简易平差'
  return '不可用'
}