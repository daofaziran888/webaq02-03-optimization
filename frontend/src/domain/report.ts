import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'report'
export const ENTITY = '测绘报告'
export const NAME = '测绘报告'
export const OPERATION_TERM = "提交报告"
export const FIELDS = ["项目名称", "完成日期", "提交单位", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["项目名称", "完成日期", "提交单位"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交报告": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按提交单位统计 */
export function reportsByUnit(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const r of listRows('report')) {
    const unit = String(r['提交单位'])
    if (!map.has(unit)) map.set(unit, [])
    map.get(unit)!.push(r)
  }
  return map
}

/** 按完成日期排序的最近报告 */
export function recentReports(count: number = 5): EntryRow[] {
  return [...listRows('report')]
    .sort((a, b) => String(b['完成日期']).localeCompare(String(a['完成日期'])))
    .slice(0, count)
}

/** 报告关联的项目平差计算 */
export function reportLinkedCalcs(projectName: string): EntryRow[] {
  return listRows('calc').filter(c =>
    String(c['项目编号']).includes(projectName.replace('测绘报告样例', 'CALC-'))
  )
}