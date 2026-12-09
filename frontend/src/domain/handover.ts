import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'
import { matchZonesForArea } from './handover-check'

export const MODULE = 'handover'
export const ENTITY = '外业交接'
export const NAME = '外业交接'
export const OPERATION_TERM = "确认交接"
export const FIELDS = ["交出人员", "接手人员", "交接区域", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["交出人员", "接手人员", "交接区域"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认交接": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

/** 按交接区域分组 */
export function handoversByZone(): Map<string, EntryRow[]> {
  const map = new Map<string, EntryRow[]>()
  for (const h of listRows('handover')) {
    const zone = String(h['交接区域'])
    if (!map.has(zone)) map.set(zone, [])
    map.get(zone)!.push(h)
  }
  return map
}

/** 人员交接次数统计 */
export function handoverPersonCount(): Record<string, { out: number; in: number }> {
  const counts: Record<string, { out: number; in: number }> = {}
  for (const h of listRows('handover')) {
    const outP = String(h['交出人员'])
    const inP = String(h['接手人员'])
    if (!counts[outP]) counts[outP] = { out: 0, in: 0 }
    if (!counts[inP]) counts[inP] = { out: 0, in: 0 }
    counts[outP].out++
    counts[inP].in++
  }
  return counts
}

/** 交接区域关联的测区：仅返回规范化精确同名的登记，近名登记不算归属 */
export function handoverLinkedZones(handoverId: number): EntryRow[] {
  const handover = listRows('handover').find(r => Number(r.id) === handoverId)
  if (!handover) return []
  const exactIds = new Set(
    matchZonesForArea(String(handover['交接区域']), listRows('zone')).exact.map(z => z.id),
  )
  return listRows('zone').filter(z => exactIds.has(Number(z.id)))
}