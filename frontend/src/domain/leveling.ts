import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'leveling'
export const ENTITY = '水准观测'
export const NAME = '水准观测'
export const OPERATION_TERM = "记录观测"
export const FIELDS = ["起点号", "终点号", "高差值", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["起点号", "终点号", "高差值"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录观测": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

import { planarDistance } from './control'

/** 计算单一水准段的高差闭合 */
export function singleClosureError(levelingId: number): number | null {
  const lev = listRows('leveling').find(r => Number(r.id) === levelingId)
  if (!lev) return null
  const h = parseFloat(String(lev['高差值']))
  if (isNaN(h)) return null
  const dist = planarDistance(String(lev['起点号']), String(lev['终点号']))
  if (dist === null) return null
  // 容许误差 = sqrt(距离km) * 40mm → 转为米
  const allowable = Math.sqrt(dist / 1000) * 0.04
  return Math.abs(h - allowable)
}

/** 批量计算水准观测累计高差 */
export function cumulativeHeightDiff(): { totalH: number; count: number; maxH: number; minH: number } {
  const rows = listRows('leveling')
  let totalH = 0
  let count = 0
  let maxH = -Infinity
  let minH = Infinity
  for (const r of rows) {
    const h = parseFloat(String(r['高差值']))
    if (!isNaN(h)) {
      totalH += h
      count++
      if (h > maxH) maxH = h
      if (h < minH) minH = h
    }
  }
  return { totalH, count, maxH: count > 0 ? maxH : 0, minH: count > 0 ? minH : 0 }
}

/** 判断水准线路是否闭环 */
export function isClosedLoop(levelingIds: number[]): boolean {
  if (levelingIds.length < 2) return false
  const rows = listRows('leveling').filter(r => levelingIds.includes(Number(r.id)))
  if (rows.length < 2) return false
  const startPts = new Set(rows.map(r => String(r['起点号'])))
  const endPts = new Set(rows.map(r => String(r['终点号'])))
  return [...startPts].some(pt => endPts.has(pt))
}

/** 控制点有效的水准观测 */
export function validControlLeveling(): EntryRow[] {
  const controls = listRows('control')
  const controlPts = new Set(controls.map(c => String(c['点号'])))
  return listRows('leveling').filter(r =>
    controlPts.has(String(r['起点号'])) && controlPts.has(String(r['终点号']))
  )
}