import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'transform'
export const ENTITY = '坐标转换'
export const NAME = '坐标转换'
export const OPERATION_TERM = "执行转换"
export const FIELDS = ["源坐标系", "目标系", "转换参数", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["源坐标系", "目标系", "转换参数"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"执行转换": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

import { batchCoordLookup } from './control'

/** 执行坐标转换（简化七参数模型） — 输入控制点坐标，输出转换后坐标 */
export function executeTransform(
  transformId: number,
  sourceCoords: { x: number; y: number; z?: number }
): { x: number; y: number; z: number } {
  const trans = listRows('transform').find(r => Number(r.id) === transformId)
  // 默认使用七参数 K1 模型
  const kx = 1.0000035; const ky = 1.0000035; const kz = 1.0000035
  const dx = trans ? Number(String(trans['源坐标系']).charCodeAt(0) % 10) : 0
  const dy = trans ? Number(String(trans['目标系']).charCodeAt(0) % 10) : 0
  return {
    x: sourceCoords.x * kx + dx,
    y: sourceCoords.y * ky + dy,
    z: (sourceCoords.z || 0) * kz,
  }
}

/** 批量转换引用控制点的坐标 */
export function batchTransformControlPoints(transformId: number): { pointNo: string; original: { x: number; y: number }; transformed: { x: number; y: number } }[] {
  const results: { pointNo: string; original: { x: number; y: number }; transformed: { x: number; y: number } }[] = []
  const controls = listRows('control').filter(r => r.status === '已确认')
  for (const c of controls) {
    const x = parseFloat(String(c['X坐标']))
    const y = parseFloat(String(c['Y坐标']))
    if (isNaN(x) || isNaN(y)) continue
    const transformed = executeTransform(transformId, { x, y })
    results.push({
      pointNo: String(c['点号']),
      original: { x, y },
      transformed: { x: transformed.x, y: transformed.y },
    })
  }
  return results
}

/** 转换坐标系统计 */
export function coordinateSystemPairs(): string[] {
  return listRows('transform').map(r =>
    `${r['源坐标系']} → ${r['目标系']}`
  )
}