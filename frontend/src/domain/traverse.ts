import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'traverse'
export const ENTITY = '导线记录'
export const NAME = '导线记录'
export const OPERATION_TERM = "记录导线"
export const FIELDS = ["测站编号", "前视点", "水平角", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["测站编号", "前视点", "水平角"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录导线": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 累计水平角 */
export function accumulatedHorizontalAngle(): number {
  return listRows('traverse').reduce((sum, r) => {
    const angle = parseFloat(String(r['水平角']))
    return sum + (isNaN(angle) ? 0 : angle)
  }, 0)
}

/** 按测站编号排序后的导线列表 */
export function orderedTraverse(): EntryRow[] {
  return [...listRows('traverse')].sort((a, b) => {
    const aId = String(a['测站编号'])
    const bId = String(b['测站编号'])
    return aId.localeCompare(bId)
  })
}

/** 导线角度闭合差（圆闭合理论值 360°） */
export function angleClosureError(): number {
  const total = accumulatedHorizontalAngle()
  const n = listRows('traverse').length
  if (n === 0) return 0
  // n边形内角和 = (n-2)*180，此处示例角度闭合
  const theorySum = (n - 2) * 180
  return Math.abs(total - theorySum)
}

/** 与前视控制点的关联检查 */
export function foresightControlCheck(): { linked: number; unlinked: number } {
  const controls = listRows('control')
  const controlPts = new Set(controls.map(c => String(c['点号'])))
  const traverses = listRows('traverse')
  let linked = 0
  let unlinked = 0
  for (const t of traverses) {
    if (controlPts.has(String(t['前视点']))) linked++
    else unlinked++
  }
  return { linked, unlinked }
}

/** 导线记录的水平角统计：均值/极差 */
export function angleStats(): { mean: number; range: number; count: number } {
  const angles = listRows('traverse')
    .map(r => parseFloat(String(r['水平角'])))
    .filter(a => !isNaN(a))
  if (angles.length === 0) return { mean: 0, range: 0, count: 0 }
  const mean = angles.reduce((s, a) => s + a, 0) / angles.length
  const range = Math.max(...angles) - Math.min(...angles)
  return { mean, range, count: angles.length }
}