import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'sketch'
export const ENTITY = '外业草图'
export const NAME = '外业草图'
export const OPERATION_TERM = "绘制草图"
export const FIELDS = ["图幅编号", "草图名称", "绘制人员", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["图幅编号", "草图名称", "绘制人员"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"绘制草图": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按绘制人员统计工作量 */
export function drawerWorkload(): Record<string, number> {
  const workload: Record<string, number> = {}
  for (const s of listRows('sketch')) {
    const drawer = String(s['绘制人员'])
    workload[drawer] = (workload[drawer] || 0) + 1
  }
  return workload
}

/** 草图关联的碎部点 */
export function sketchLinkedDetails(sketchId: number): EntryRow[] {
  const sketch = listRows('sketch').find(r => Number(r.id) === sketchId)
  if (!sketch) return []
  const details = listRows('detail')
  return details.filter(d =>
    String(d['连接关系']).includes(String(sketch['图幅编号']))
  )
}

/** 草图关联的审查记录 */
export function sketchLinkedReview(sketchId: number): EntryRow | null {
  const sketch = listRows('sketch').find(r => Number(r.id) === sketchId)
  if (!sketch) return null
  return listRows('review').find(r =>
    String(r['图幅编号']) === String(sketch['图幅编号'])
  ) || null
}

/** 草图关联的界址记录 */
export function sketchLinkedBoundaries(sketchId: number): EntryRow[] {
  const sketch = listRows('sketch').find(r => Number(r.id) === sketchId)
  if (!sketch) return []
  return listRows('boundary').filter(b =>
    String(b['登记编号']).includes(String(sketch['图幅编号']).replace('SKET-', ''))
  )
}