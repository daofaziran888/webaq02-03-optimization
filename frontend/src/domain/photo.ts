import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'photo'
export const ENTITY = '实地拍照'
export const NAME = '实地拍照'
export const OPERATION_TERM = "记录照片"
export const FIELDS = ["照片编号", "拍摄对象", "拍摄方位", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["照片编号", "拍摄对象", "拍摄方位"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录照片": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按拍摄方位分组 */
export function photosByDirection(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const p of listRows('photo')) {
    const dir = String(p['拍摄方位'])
    if (!map.has(dir)) map.set(dir, [])
    map.get(dir)!.push(p)
  }
  return map
}

/** 按拍摄对象类型统计 */
export function photoSubjectCounts(): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const p of listRows('photo')) {
    const subj = String(p['拍摄对象'])
    counts[subj] = (counts[subj] || 0) + 1
  }
  return counts
}

/** 关联标石的拍照 */
export function photoLinkedMonuments(): { photoNo: string; monumentPoint: string }[] {
  const monuments = listRows('monument')
  const result: { photoNo: string; monumentPoint: string }[] = []
  for (const p of listRows('photo')) {
    const mon = monuments.find(m =>
      String(p['拍摄对象']).includes(String(m['点号']))
    )
    if (mon) {
      result.push({ photoNo: String(p['照片编号']), monumentPoint: String(mon['点号']) })
    }
  }
  return result
}