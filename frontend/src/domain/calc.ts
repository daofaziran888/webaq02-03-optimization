import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'calc'
export const ENTITY = '平差计算'
export const NAME = '平差计算'
export const OPERATION_TERM = "执行计算"
export const FIELDS = ["项目编号", "平差方法", "闭合精度", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["项目编号", "平差方法", "闭合精度"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"执行计算": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 平差方法统计 */
export function adjustmentMethodStats(): Record<string, number> {
  const stats: Record<string, number> = {}
  for (const r of listRows('calc')) {
    const method = String(r['平差方法'])
    stats[method] = (stats[method] || 0) + 1
  }
  return stats
}

/** 有效性检查：平差计算是否关联了控制点 */
export function calcControlBinding(projectId: string): boolean {
  const controls = listRows('control')
  return controls.some(c => String(c['登记编号']).includes(projectId))
}

/** 闭合精度统计 */
export function closurePrecisionStats(): { qualified: number; unqualified: number } {
  let qualified = 0
  let unqualified = 0
  for (const r of listRows('calc')) {
    const precision = parseFloat(String(r['闭合精度']))
    if (isNaN(precision)) { unqualified++; continue }
    if (precision < 0.05) qualified++
    else unqualified++
  }
  return { qualified, unqualified }
}