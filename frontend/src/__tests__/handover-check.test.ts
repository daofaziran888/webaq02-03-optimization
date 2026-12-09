// @ts-nocheck
/**
 * 外业交接区域核对 / 同名登记冲突 / 回执快照 的关键链路测试。
 * 场景与线上验收一致：北岭-2(HAND-A→ZONE-A)、近名北岭-20(ZONE-B20)、
 * 南沟段(HAND-SOUTH→ZONE-NG)、撤回 A 后同名登记 ZONE-C、历史 HAND-HIST。
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { saveRows, listRows } from '../data/local-store'
import { resetReceipts, findReceiptByHandoverNo } from '../data/receipt-store'
import {
  normalizeName,
  matchZonesForArea,
  reconcileHandover,
  pickAnchorId,
  confirmHandoverAcceptance,
  lookupReceiptByNo,
  backfillHistoricalReceipts,
} from '../domain/handover-check'
import type { EntryRow } from '../data/types'

function handover(partial: Partial<EntryRow> & { id: number }): EntryRow {
  return {
    status: '待确认', pending: true, abnormal: false,
    交出人员: '周工', 接手人员: '吴工', 交接区域: '北岭-2',
    登记编号: `HAND-${partial.id}`, 负责人: '周工', 生效版本: 'v1', 附注: '',
    ...partial,
  } as EntryRow
}

function zone(partial: Partial<EntryRow> & { id: number }): EntryRow {
  return {
    status: '已确认', pending: false, abnormal: false,
    测区名称: '北岭-2', 坐标范围: '', 作业日期: '',
    登记编号: `ZONE-${partial.id}`, 负责人: '', 生效版本: 'v1', 附注: '',
    ...partial,
  } as EntryRow
}

function seedScenario() {
  resetReceipts()
  saveRows('zone', [
    zone({ id: 101, 测区名称: '北岭-20', 登记编号: 'ZONE-B20', 负责人: '钱工' }),
    zone({ id: 102, 测区名称: '北岭-2', 登记编号: 'ZONE-A', 负责人: '周工' }),
    zone({ id: 103, 测区名称: '南沟段', 登记编号: 'ZONE-NG' }),
  ])
  saveRows('handover', [
    handover({ id: 397, 登记编号: 'HAND-A', 交接区域: '北岭-2' }),
    handover({ id: 398, 登记编号: 'HAND-SOUTH', 交接区域: '南沟段' }),
    handover({ id: 399, 登记编号: 'HAND-OLD', 交接区域: '北岭-2', status: '已确认', pending: false }),
    handover({ id: 400, 登记编号: 'HAND-B20', 交接区域: '北岭-20', 交出人员: '钱工', 接手人员: '孙工' }),
  ])
}

describe('名称规范化与精确匹配', () => {
  it('北岭-2 与 北岭-20 规范化后仍不相等', () => {
    expect(normalizeName('北岭-2')).toBe('北岭-2')
    expect(normalizeName('北岭-20')).toBe('北岭-20')
    expect(normalizeName(' 北岭－2 ')).toBe('北岭-2')
    expect(normalizeName('北岭-2')).not.toBe(normalizeName('北岭-20'))
  })

  it('北岭-2 只精确归属 ZONE-A，北岭-20 进入近名列表且排在前面的相似位', () => {
    seedScenario()
    const match = matchZonesForArea('北岭-2', listRows('zone'))
    expect(match.exact.map((z) => z.code)).toEqual(['ZONE-A'])
    expect(match.near.map((z) => z.code)).toContain('ZONE-B20')
    expect(match.near[0].code).toBe('ZONE-B20')
  })

  it('旧的 includes 式关联不会把 HAND-A 连到北岭-20', () => {
    seedScenario()
    const check = reconcileHandover(397)!
    expect(check.anchor.exact.every((z) => z.code !== 'ZONE-B20')).toBe(true)
    expect(check.anchor.exact[0].code).toBe('ZONE-A')
    expect(check.anchor.near.some((z) => z.code === 'ZONE-B20')).toBe(true)
  })
})

describe('核对与确认主链路', () => {
  beforeEach(seedScenario)

  it('查询北岭-2 自动锚定 HAND-A（而非排在前面的北岭-20 单）', () => {
    const rows = listRows('handover').filter((r) =>
      String(r['交接区域']).includes('北岭-2'),
    )
    const anchorId = pickAnchorId(rows, '北岭-2')
    expect(anchorId).toBe(397)
  })

  it('HAND-A 初始核对建议 ZONE-A，同批包含南沟段且可接领', () => {
    const check = reconcileHandover(397)!
    expect(check.anchor.suggestedZoneId).toBe(102)
    const south = check.batch.find((s) => s.handoverNo === 'HAND-SOUTH')
    expect(south).toBeTruthy()
    expect(south?.actionable).toBe(true)
    expect(south?.exact[0].code).toBe('ZONE-NG')
  })

  it('确认 HAND-A→ZONE-A 生成回执，南沟段在回执中为仍待办并带可接领登记号', () => {
    const result = confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 102 }])
    expect(result.ok).toBe(true)
    const receipt = result.receipt!
    expect(receipt.handoverNo).toBe('HAND-A')
    expect(receipt.receiver).toBe('吴工')
    const a = receipt.segments.find((s) => s.handoverNo === 'HAND-A')!
    expect(a.outcome).toBe('accepted')
    expect(a.zoneCode).toBe('ZONE-A')
    const south = receipt.segments.find((s) => s.handoverNo === 'HAND-SOUTH')!
    expect(south.outcome).toBe('pending')
    expect(south.pendingZoneCode).toBe('ZONE-NG')
    // 交接行落盘为已确认并带快照
    const row = listRows('handover').find((r) => r.id === 397)!
    expect(row.status).toBe('已确认')
    expect(row['核对登记编号']).toBe('ZONE-A')
  })

  it('同一次确认遇到两个同名登记时，必须显式选择当前有效登记；撤回的 A 不可绑定', () => {
    // 别的标签页：撤回 ZONE-A，登记同名 ZONE-C
    const zones = listRows('zone').map((z) =>
      z.id === 102 ? { ...z, status: '已撤回' } : z,
    )
    zones.push(zone({ id: 204, 测区名称: '北岭-2', 登记编号: 'ZONE-C', status: '已确认' }))
    saveRows('zone', zones)

    const check = reconcileHandover(397)!
    expect(check.anchor.duplicate).toBe(true)
    expect(check.anchor.exact.map((z) => z.code).sort()).toEqual(['ZONE-A', 'ZONE-C'])
    expect(check.anchor.suggestedZoneId).toBeNull()

    // 试图沿用旧结果绑定已撤回的 ZONE-A 必须被拒绝
    const stale = confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 102 }])
    expect(stale.ok).toBe(false)
    expect(stale.message).toContain('已撤回')

    // 显式选择 ZONE-C 才确认成功，回执快照为 ZONE-C
    const result = confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 204 }])
    expect(result.ok).toBe(true)
    const a = result.receipt!.segments.find((s) => s.handoverNo === 'HAND-A')!
    expect(a.zoneCode).toBe('ZONE-C')
    expect(a.zoneId).toBe(204)
  })

  it('名称不一致的选择会被阻止（防重名误关联）', () => {
    const result = confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 101 }]) // ZONE-B20=北岭-20
    expect(result.ok).toBe(false)
    expect(result.message).toContain('不是同一名称')
  })

  it('南沟段可从原交接找到并单独接领，回执合并为已接手 ZONE-NG', () => {
    confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 102 }])
    const southCheck = reconcileHandover(398)!
    const southZone = southCheck.anchor.exact[0]
    const result = confirmHandoverAcceptance(397, [{ handoverId: 398, zoneId: southZone.id }])
    expect(result.ok).toBe(true)
    const south = result.receipt!.segments.find((s) => s.handoverNo === 'HAND-SOUTH')!
    expect(south.outcome).toBe('accepted')
    expect(south.zoneCode).toBe('ZONE-NG')
    // 按 HAND-SOUTH 单号也能查到同一张聚合回执
    expect(findReceiptByHandoverNo('HAND-SOUTH')?.receiptNo).toBe(result.receipt!.receiptNo)
  })
})

describe('历史回执不可变', () => {
  beforeEach(seedScenario)

  it('撤回前已完成的 HAND-OLD 经补录后，撤回 A + 新增 C 仍能查回当时的吴工与 ZONE-A', () => {
    const created = backfillHistoricalReceipts()
    expect(created.some((r) => r.handoverNo === 'HAND-OLD')).toBe(true)

    // 场景推进：A 撤回、同名 C 登记
    const zones = listRows('zone').map((z) =>
      z.id === 102 ? { ...z, status: '已撤回' } : z,
    )
    zones.push(zone({ id: 204, 测区名称: '北岭-2', 登记编号: 'ZONE-C', status: '已确认' }))
    saveRows('zone', zones)

    const receipt = lookupReceiptByNo('HAND-OLD')!
    expect(receipt).toBeTruthy()
    expect(receipt.receiver).toBe('吴工')
    expect(receipt.segments[0].zoneCode).toBe('ZONE-A')
    expect(receipt.segments[0].outcome).toBe('accepted')
  })

  it('已带行内快照的历史单直接按快照还原，不受当前重名测区影响', () => {
    saveRows('handover', [
      handover({
        id: 399, 登记编号: 'HAND-HIST2', 交接区域: '北岭-2', status: '已确认', pending: false,
        核对登记编号: 'ZONE-A', 核对测区名称: '北岭-2', 接领人快照: '吴工',
        交出人员快照: '郑工', 确认时间: '2026-12-08 10:00:00',
      }),
    ])
    const receipt = lookupReceiptByNo('HAND-HIST2')!
    expect(receipt.receiver).toBe('吴工')
    expect(receipt.segments[0].zoneCode).toBe('ZONE-A')
  })

  it('清空/重查不会把回执误关联到重名测区：按单号精确索引', () => {
    confirmHandoverAcceptance(397, [{ handoverId: 397, zoneId: 102 }])
    // 数据变化后再查询与清空，回执仍按 HAND-A 精确命中 ZONE-A 快照
    const again = lookupReceiptByNo('HAND-A')
    expect(again?.segments[0].zoneCode).toBe('ZONE-A')
    expect(lookupReceiptByNo('HAND-A-20')).toBeNull()
  })
})
