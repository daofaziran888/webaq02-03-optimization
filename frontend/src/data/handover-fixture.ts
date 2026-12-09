import type { EntryRow } from './types'

/**
 * 外业交接生产台账种子：固定 400 笔，其中包含本次区域核对场景的关键单子：
 *
 * - id 397 HAND-A：周工交出、吴工接手，交接区域「北岭-2」（待确认）
 * - id 398 HAND-SOUTH：周工 → 吴工，交接区域「南沟段」（待确认，测区已核对）
 * - id 399 HAND-HIST：撤回前已完成的「北岭-2」交接（已确认，带当时快照）
 * - id 400 HAND-B20：名称接近的「北岭-20」交接（诱饵，不得被归到北岭-2）
 *
 * 测区登记见 SCENARIO_ZONES：ZONE-B20=北岭-20（排在前面的近名登记）、
 * ZONE-A=北岭-2、ZONE-NG=南沟段。ZONE-C 由场景运行时（别的标签页）登记。
 */

export const PRODUCTION_HANDOVER_COUNT = 400

function fillerRow(id: number): EntryRow {
  const status = id % 9 === 0 ? '已撤回' : ['草稿', '待确认', '已确认'][id % 3]
  return {
    id,
    status,
    pending: status !== '已确认' && status !== '已撤回',
    abnormal: id % 11 === 0,
    交出人员: `交出员${(id % 13) + 1}`,
    接手人员: `接手员${(id % 13) + 1}`,
    交接区域: `生产区段${String(id).padStart(3, '0')}`,
    登记编号: `HAND-${String(id).padStart(4, '0')}`,
    负责人: `负责人${(id % 9) + 1}`,
    生效版本: 'v1.0',
    附注: '生产台账例行交接',
  }
}

export function buildProductionHandovers(): EntryRow[] {
  const rows: EntryRow[] = []
  for (let id = 1; id <= 396; id += 1) {
    rows.push(fillerRow(id))
  }
  rows.push({
    id: 397,
    status: '待确认',
    pending: true,
    abnormal: false,
    交出人员: '周工',
    接手人员: '吴工',
    交接区域: '北岭-2',
    登记编号: 'HAND-A',
    负责人: '周工',
    生效版本: 'v1.2',
    附注: '北岭二段交接，需核对实际测区登记号',
  })
  rows.push({
    id: 398,
    status: '待确认',
    pending: true,
    abnormal: false,
    交出人员: '周工',
    接手人员: '吴工',
    交接区域: '南沟段',
    登记编号: 'HAND-SOUTH',
    负责人: '周工',
    生效版本: 'v1.1',
    附注: '南沟段已核对，准备随北岭-2 同批接领',
  })
  rows.push({
    id: 399,
    status: '已确认',
    pending: false,
    abnormal: false,
    交出人员: '郑工',
    接手人员: '吴工',
    交接区域: '北岭-2',
    登记编号: 'HAND-HIST',
    负责人: '郑工',
    生效版本: 'v1.0',
    附注: '撤回前已完成的北岭-2 交接',
    回执编号: 'RC-HAND-HIST-20261208',
    核对登记编号: 'ZONE-A',
    核对测区名称: '北岭-2',
    交出人员快照: '郑工',
    接领人快照: '吴工',
    确认时间: '2026-12-08 16:05:00',
  })
  rows.push({
    id: 400,
    status: '待确认',
    pending: true,
    abnormal: false,
    交出人员: '钱工',
    接手人员: '孙工',
    交接区域: '北岭-20',
    登记编号: 'HAND-B20',
    负责人: '钱工',
    生效版本: 'v1.0',
    附注: '北岭-20 与北岭-2 名称接近，注意辨别',
  })
  return rows
}

/** 场景测区登记（追加在通用示例测区之后；近名 ZONE-B20 放在最前） */
export const SCENARIO_ZONES: EntryRow[] = [
  {
    id: 101,
    status: '已确认',
    pending: false,
    abnormal: false,
    测区名称: '北岭-20',
    坐标范围: 'E116.20/N39.90',
    作业日期: '2026-11-01',
    登记编号: 'ZONE-B20',
    负责人: '钱工',
    生效版本: 'v1.0',
    附注: '北岭-20 登记，名称与北岭-2 接近',
  },
  {
    id: 102,
    status: '已确认',
    pending: false,
    abnormal: false,
    测区名称: '北岭-2',
    坐标范围: 'E116.02/N39.92',
    作业日期: '2026-11-02',
    登记编号: 'ZONE-A',
    负责人: '周工',
    生效版本: 'v1.2',
    附注: 'HAND-A 周工交出的北岭-2 对应登记',
  },
  {
    id: 103,
    status: '已确认',
    pending: false,
    abnormal: false,
    测区名称: '南沟段',
    坐标范围: 'E116.08/N39.88',
    作业日期: '2026-11-03',
    登记编号: 'ZONE-NG',
    负责人: '周工',
    生效版本: 'v1.1',
    附注: '南沟段已核对，符合接领条件',
  },
]
