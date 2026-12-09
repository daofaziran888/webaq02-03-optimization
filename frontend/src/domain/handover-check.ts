/**
 * 外业交接「区域查询 → 归属核对 → 确认接领 → 交接回执」领域逻辑。
 *
 * 关键规则：
 * 1. 交接区域与测区名称按「规范化后的精确同名」建立归属，禁止用 includes 模糊包含，
 *    否则「北岭-2」会被错误归属到近名的「北岭-20」。
 * 2. 同名登记可能有多笔（原 ZONE-A 撤回后又登记同名 ZONE-C），核对台必须把两笔都
 *    摆出来并要求明确选择；确认时重新读盘、重新校验，绝不沿用上次核对结果。
 * 3. 只有「已确认（已核对）」的测区登记可以接领；已撤回/草稿/待确认不可绑定。
 * 4. 确认即生成不可改写的回执快照，历史回执按原单号永远可查当时的接领人与登记号。
 */

import { listRows, refreshFromStorage, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  findReceiptByHandoverNo,
  loadReceiptBook,
  saveReceiptRecord,
} from '@/data/receipt-store'
import type { HandoverReceipt, ReceiptSegment } from '@/data/receipt-store'

export const HANDOVER_MODULE = 'handover'
export const AREA_FIELD = '交接区域'
export const HANDOVER_NO_FIELD = '登记编号'
export const GIVER_FIELD = '交出人员'
export const RECEIVER_FIELD = '接手人员'
export const ZONE_NAME_FIELD = '测区名称'
export const ZONE_CODE_FIELD = '登记编号'
export const STATUS_CONFIRMED = '已确认'
export const STATUS_WITHDRAWN = '已撤回'

/* ------------------------------------------------------------------ */
/* 名称规范化与相似度                                                  */
/* ------------------------------------------------------------------ */

/**
 * 规范化区域/测区名称：NFKC（全角数字/连字符转半角）、去除所有空白、
 * 统一各类连字符。注意不会把「2」和「20」做数值归并，二者仍是不同名称。
 */
export function normalizeName(input: unknown): string {
  return String(input ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[－—–―−﹣]/g, '-')
    .trim()
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = cur[j]
  }
  return prev[b.length]
}

/** 0~1 的名称相似度（1 为完全相同） */
export function nameSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length, 1)
  return 1 - levenshtein(a, b) / maxLen
}

/* ------------------------------------------------------------------ */
/* 测区候选匹配                                                        */
/* ------------------------------------------------------------------ */

export interface ZoneCandidate {
  id: number
  code: string
  name: string
  status: string
  owner: string
  /** 已确认=已核对，可接领 */
  acceptable: boolean
  match: 'exact' | 'near'
  similarity: number
}

function toZoneCandidate(row: EntryRow, match: 'exact' | 'near', similarity = 1): ZoneCandidate {
  const status = String(row.status ?? '')
  return {
    id: Number(row.id),
    code: String(row[ZONE_CODE_FIELD] ?? ''),
    name: String(row[ZONE_NAME_FIELD] ?? ''),
    status,
    owner: String(row['负责人'] ?? ''),
    acceptable: status === STATUS_CONFIRMED,
    match,
    similarity,
  }
}

export interface AreaZoneMatch {
  /** 规范化后的查询区域名 */
  area: string
  /** 精确同名登记（可能多笔 → 同名冲突），可接领的排在前面 */
  exact: ZoneCandidate[]
  /** 名称接近但不同名的登记（如 北岭-20），仅作人工辨别，永不自动归属 */
  near: ZoneCandidate[]
}

/** 按交接区域解析全部测区候选：精确同名与近名严格分开 */
export function matchZonesForArea(areaRaw: string, zones: EntryRow[]): AreaZoneMatch {
  const area = normalizeName(areaRaw)
  const exact: ZoneCandidate[] = []
  const near: ZoneCandidate[] = []
  if (!area) return { area, exact, near }

  for (const zone of zones) {
    const name = normalizeName(zone[ZONE_NAME_FIELD])
    if (!name) continue
    if (name === area) {
      exact.push(toZoneCandidate(zone, 'exact', 1))
      continue
    }
    const similarity = nameSimilarity(area, name)
    const substringRelated = name.includes(area) || area.includes(name)
    const lengthClose = Math.abs(name.length - area.length) <= 4
    if (similarity >= 0.55 || (substringRelated && lengthClose)) {
      near.push(toZoneCandidate(zone, 'near', similarity))
    }
  }

  exact.sort((a, b) => Number(b.acceptable) - Number(a.acceptable) || a.id - b.id)
  near.sort((a, b) => b.similarity - a.similarity || a.id - b.id)
  return { area, exact, near }
}

/* ------------------------------------------------------------------ */
/* 单笔交接的核对结果                                                   */
/* ------------------------------------------------------------------ */

export interface SegmentCheck {
  handoverId: number
  handoverNo: string
  giver: string
  receiver: string
  area: string
  status: string
  /** 交接单本身仍在流程中（未确认、未撤回） */
  open: boolean
  exact: ZoneCandidate[]
  near: ZoneCandidate[]
  /** 仍可接领：单子未办结且存在已确认的精确同名登记 */
  actionable: boolean
  /** 存在多笔精确同名登记（同名冲突） */
  duplicate: boolean
  /** 唯一可接领精确登记时的建议选择；冲突时为 null，强制人工明确选择 */
  suggestedZoneId: number | null
}

export function buildSegmentCheck(handover: EntryRow, zones: EntryRow[]): SegmentCheck {
  const areaRaw = String(handover[AREA_FIELD] ?? '')
  const match = matchZonesForArea(areaRaw, zones)
  const status = String(handover.status ?? '')
  const open = status !== STATUS_CONFIRMED && status !== STATUS_WITHDRAWN
  const acceptableExact = match.exact.filter((zone) => zone.acceptable)
  const suggestedZoneId =
    match.exact.length === 1 && match.exact[0].acceptable ? match.exact[0].id : null
  return {
    handoverId: Number(handover.id),
    handoverNo: String(handover[HANDOVER_NO_FIELD] ?? handover.id),
    giver: String(handover[GIVER_FIELD] ?? ''),
    receiver: String(handover[RECEIVER_FIELD] ?? ''),
    area: match.area || areaRaw.trim(),
    status,
    open,
    exact: match.exact,
    near: match.near,
    actionable: open && acceptableExact.length > 0,
    duplicate: match.exact.length > 1,
    suggestedZoneId,
  }
}

export interface HandoverCheck {
  anchorId: number
  handoverNo: string
  area: string
  anchor: SegmentCheck
  /** 同批交接段：同一交出/接手双方，或带显式批次字段 */
  batch: SegmentCheck[]
  /** 其他仍可接领的段（如吴工名下其他已核对段），用于从原交接找到当前可办段 */
  actionableOthers: SegmentCheck[]
  generatedAt: string
}

function pairKey(row: EntryRow): string {
  return `${String(row[GIVER_FIELD] ?? '')}||${String(row[RECEIVER_FIELD] ?? '')}`
}

function explicitBatch(row: EntryRow): string {
  return String(row['交接批次'] ?? row['批次'] ?? row['同批单号'] ?? row['关联单号'] ?? '').trim()
}

/** 重新核对某笔交接：读最新台账，给出同名登记、近名登记与同批可办段 */
export function reconcileHandover(anchorId: number): HandoverCheck | null {
  refreshFromStorage()
  const handovers = listRows(HANDOVER_MODULE)
  const zones = listRows('zone')
  const anchorRow = handovers.find((row) => Number(row.id) === Number(anchorId))
  if (!anchorRow) return null

  const anchor = buildSegmentCheck(anchorRow, zones)
  const anchorPair = pairKey(anchorRow)
  const batch: SegmentCheck[] = []
  const actionableOthers: SegmentCheck[] = []

  for (const row of handovers) {
    if (Number(row.id) === Number(anchorId)) continue
    const segment = buildSegmentCheck(row, zones)
    const sameBatch = explicitBatch(row) !== '' || pairKey(row) === anchorPair
    if (sameBatch) {
      batch.push(segment)
    } else if (segment.actionable) {
      actionableOthers.push(segment)
    }
  }
  batch.sort((a, b) => a.handoverId - b.handoverId)
  actionableOthers.sort((a, b) => a.handoverId - b.handoverId)

  return {
    anchorId: Number(anchorId),
    handoverNo: anchor.handoverNo,
    area: anchor.area,
    anchor,
    batch,
    actionableOthers,
    generatedAt: new Date().toISOString(),
  }
}

/**
 * 工作台查询后自动带出的锚点交接：
 * 有区域条件时优先精确同名的单子；再优先「未办结 + 存在可接领登记」。
 */
export function pickAnchorId(rows: EntryRow[], queryArea?: string): number | null {
  if (!rows.length) return null
  refreshFromStorage()
  const zones = listRows('zone')
  const query = normalizeName(queryArea ?? '')

  let candidates = rows
  if (query) {
    const exactArea = rows.filter((row) => normalizeName(row[AREA_FIELD]) === query)
    if (exactArea.length > 0) candidates = exactArea
  }

  const scored = candidates.map((row) => ({ row, segment: buildSegmentCheck(row, zones) }))
  const openActionable = scored.filter((item) => item.segment.open && item.segment.actionable)
  const openOnly = scored.filter((item) => item.segment.open)
  const pool = openActionable.length > 0 ? openActionable : openOnly.length > 0 ? openOnly : scored
  pool.sort((a, b) => Number(a.row.id) - Number(b.row.id))
  return Number(pool[0].row.id)
}

/* ------------------------------------------------------------------ */
/* 时间与回执快照                                                        */
/* ------------------------------------------------------------------ */

export function formatNow(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function segmentFromRowSnapshot(row: EntryRow, zone?: ZoneCandidate): ReceiptSegment {
  const no = String(row[HANDOVER_NO_FIELD] ?? row.id)
  const giver = String(row[GIVER_FIELD] ?? '')
  const receiver = String(row[RECEIVER_FIELD] ?? '')
  return {
    area: String(row[AREA_FIELD] ?? ''),
    handoverNo: no,
    handoverId: Number(row.id),
    giver: String(row['交出人员快照'] ?? giver),
    receiver: String(row['接领人快照'] ?? receiver),
    outcome: 'accepted',
    zoneId: zone?.id ?? (row['核对测区ID'] ? Number(row['核对测区ID']) : undefined),
    zoneCode: String(row['核对登记编号'] ?? zone?.code ?? ''),
    zoneName: String(row['核对测区名称'] ?? zone?.name ?? ''),
    zoneStatus: zone?.status ?? String(row['核对测区状态'] ?? STATUS_CONFIRMED),
    confirmedAt: String(row['确认时间'] ?? ''),
  }
}

/** 从已确认交接行上的快照字段还原历史回执（不依赖当前测区表） */
export function deriveReceiptFromRow(row: EntryRow, zone?: ZoneCandidate): HandoverReceipt | null {
  const no = String(row[HANDOVER_NO_FIELD] ?? row.id)
  const segment = segmentFromRowSnapshot(row, zone)
  if (!segment.zoneCode) return null
  const confirmedAt = segment.confirmedAt || formatNow()
  return {
    receiptNo: String(row['回执编号'] ?? `RC-LEGACY-${no}`),
    handoverNo: no,
    anchorHandoverId: Number(row.id),
    giver: segment.giver,
    receiver: segment.receiver,
    createdAt: confirmedAt,
    updatedAt: confirmedAt,
    version: 1,
    segments: [segment],
    legacy: true,
  }
}

/** 按原单号查回执：先查回执簿，再从已确认行快照/当前唯一精确登记还原 */
export function lookupReceiptByNo(query: string): HandoverReceipt | null {
  const key = String(query ?? '').trim()
  if (!key) return null
  const bookHit = findReceiptByHandoverNo(key)
  if (bookHit) return bookHit

  refreshFromStorage()
  const handover = listRows(HANDOVER_MODULE).find(
    (row) => String(row[HANDOVER_NO_FIELD] ?? '') === key || String(row.id) === key,
  )
  if (!handover || String(handover.status) !== STATUS_CONFIRMED) return null

  if (handover['核对登记编号']) {
    return deriveReceiptFromRow(handover)
  }
  const { exact } = matchZonesForArea(String(handover[AREA_FIELD] ?? ''), listRows('zone'))
  if (exact.length === 1) {
    return deriveReceiptFromRow(handover, exact[0])
  }
  return null
}

/**
 * 首次进入交接台时为「撤回前已完成、但没走过新回执流程」的历史交接补录快照：
 * 趁同名冲突尚未发生，把当时唯一精确匹配的登记号与接领人固化进回执。
 * 已有回执/行内快照/当前存在同名冲突时不补录，避免猜测。
 */
export function backfillHistoricalReceipts(): HandoverReceipt[] {
  refreshFromStorage()
  const book = loadReceiptBook()
  const handovers = listRows(HANDOVER_MODULE)
  const zones = listRows('zone')
  const working = [...handovers]
  const created: HandoverReceipt[] = []

  for (const row of handovers) {
    const no = String(row[HANDOVER_NO_FIELD] ?? row.id)
    if (String(row.status) !== STATUS_CONFIRMED) continue
    if (book.index[no] || book.receipts.some((item) => item.handoverNo === no)) continue
    if (row['核对登记编号']) {
      const legacy = deriveReceiptFromRow(row)
      if (legacy) {
        saveReceiptRecord(legacy)
        created.push(legacy)
      }
      continue
    }
    const { exact } = matchZonesForArea(String(row[AREA_FIELD] ?? ''), zones)
    if (exact.length !== 1) continue
    const zone = exact[0]
    const now = formatNow()
    const receipt: HandoverReceipt = {
      receiptNo: `RC-BACKFILL-${no}-${Date.now().toString(36).toUpperCase()}`,
      handoverNo: no,
      anchorHandoverId: Number(row.id),
      giver: String(row[GIVER_FIELD] ?? ''),
      receiver: String(row[RECEIVER_FIELD] ?? ''),
      createdAt: now,
      updatedAt: now,
      version: 1,
      backfilled: true,
      segments: [
        {
          area: String(row[AREA_FIELD] ?? ''),
          handoverNo: no,
          handoverId: Number(row.id),
          giver: String(row[GIVER_FIELD] ?? ''),
          receiver: String(row[RECEIVER_FIELD] ?? ''),
          outcome: 'accepted',
          zoneId: zone.id,
          zoneCode: zone.code,
          zoneName: zone.name,
          zoneStatus: zone.status,
          confirmedAt: now,
        },
      ],
    }
    saveReceiptRecord(receipt)
    const pos = working.findIndex((item) => Number(item.id) === Number(row.id))
    if (pos >= 0) {
      working[pos] = {
        ...working[pos],
        回执编号: receipt.receiptNo,
        核对登记编号: zone.code,
        核对测区名称: zone.name,
        核对测区ID: zone.id,
        核对测区状态: zone.status,
        接领人快照: String(row[RECEIVER_FIELD] ?? ''),
        交出人员快照: String(row[GIVER_FIELD] ?? ''),
        确认时间: now,
      }
    }
    created.push(receipt)
  }

  if (created.length > 0) {
    saveRows(HANDOVER_MODULE, working)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('handover-data-changed'))
    }
  }
  return created
}

/* ------------------------------------------------------------------ */
/* 确认交接（带显式登记选择 + 回执快照）                                 */
/* ------------------------------------------------------------------ */

export interface ConfirmItem {
  handoverId: number
  /** 用户在核对台明确选择的测区登记 ID */
  zoneId: number
}

export interface ConfirmResult {
  ok: boolean
  message: string
  receipt?: HandoverReceipt
  check?: HandoverCheck
}

function emitDataChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('handover-data-changed'))
  }
}

/**
 * 确认一批交接段。每个 item 都重新读盘并校验：
 * 交接单存在、测区存在、名称精确同名、测区状态为已确认。
 * 任何一笔不满足都会整体失败，绝不沿用旧核对结果。
 */
export function confirmHandoverAcceptance(
  anchorId: number,
  items: ConfirmItem[],
  extraContextIds: number[] = [],
): ConfirmResult {
  if (items.length === 0) {
    return { ok: false, message: '请先明确选择要接领的测区登记' }
  }
  refreshFromStorage()
  const handovers = listRows(HANDOVER_MODULE)
  const zones = listRows('zone')
  const anchor = handovers.find((row) => Number(row.id) === Number(anchorId))
  if (!anchor) return { ok: false, message: '找不到所选交接单，可能已被其他标签页改动，请重新核对' }

  const acceptedSegments: ReceiptSegment[] = []
  const updates = new Map<number, EntryRow>()

  for (const item of items) {
    const handover = handovers.find((row) => Number(row.id) === Number(item.handoverId))
    if (!handover) {
      return { ok: false, message: `交接单 #${item.handoverId} 不存在，请重新核对` }
    }
    const zone = zones.find((row) => Number(row.id) === Number(item.zoneId))
    if (!zone) {
      return { ok: false, message: '所选测区登记已不存在，请重新核对' }
    }
    if (normalizeName(zone[ZONE_NAME_FIELD]) !== normalizeName(handover[AREA_FIELD])) {
      return {
        ok: false,
        message: `登记号 ${String(zone[ZONE_CODE_FIELD])} 的测区名称「${String(
          zone[ZONE_NAME_FIELD],
        )}」与交接区域「${String(handover[AREA_FIELD])}」不是同一名称，已阻止确认`,
      }
    }
    if (String(zone.status) !== STATUS_CONFIRMED) {
      return {
        ok: false,
        message: `测区登记 ${String(zone[ZONE_CODE_FIELD])} 当前为「${String(
          zone.status,
        )}」，尚未核对确认，不能接领`,
      }
    }

    const now = formatNow()
    updates.set(Number(handover.id), {
      ...handover,
      status: STATUS_CONFIRMED,
      pending: false,
      abnormal: false,
      核对登记编号: String(zone[ZONE_CODE_FIELD]),
      核对测区名称: String(zone[ZONE_NAME_FIELD]),
      核对测区ID: Number(zone.id),
      核对测区状态: String(zone.status),
      接领人快照: String(handover[RECEIVER_FIELD] ?? ''),
      交出人员快照: String(handover[GIVER_FIELD] ?? ''),
      确认时间: now,
    })
    acceptedSegments.push({
      area: String(handover[AREA_FIELD] ?? ''),
      handoverNo: String(handover[HANDOVER_NO_FIELD] ?? handover.id),
      handoverId: Number(handover.id),
      giver: String(handover[GIVER_FIELD] ?? ''),
      receiver: String(handover[RECEIVER_FIELD] ?? ''),
      outcome: 'accepted',
      zoneId: Number(zone.id),
      zoneCode: String(zone[ZONE_CODE_FIELD]),
      zoneName: String(zone[ZONE_NAME_FIELD]),
      zoneStatus: String(zone.status),
      confirmedAt: now,
    })
  }

  // 先落交接状态与快照字段
  let nextHandovers = handovers.map((row) => updates.get(Number(row.id)) ?? row)
  saveRows(HANDOVER_MODULE, nextHandovers)

  const anchorNo = String(anchor[HANDOVER_NO_FIELD] ?? anchorId)
  const existing = findReceiptByHandoverNo(anchorNo)
  const now = formatNow()
  const receiptNo = existing?.receiptNo ?? `RC-${anchorNo}-${Date.now().toString(36).toUpperCase()}`

  // 重新核对当前同批段，补齐「仍待办」段（如南沟段）的状态与可接领登记号
  const freshCheck = reconcileHandover(anchorId)
  const contextSegments: SegmentCheck[] = freshCheck
    ? [freshCheck.anchor, ...freshCheck.batch]
    : []
  if (extraContextIds.length > 0) {
    const allNow = listRows(HANDOVER_MODULE)
    const zonesNow = listRows('zone')
    const knownIds = new Set(contextSegments.map((segment) => segment.handoverId))
    for (const extraId of extraContextIds) {
      if (knownIds.has(Number(extraId))) continue
      const row = allNow.find((item) => Number(item.id) === Number(extraId))
      if (row) contextSegments.push(buildSegmentCheck(row, zonesNow))
    }
  }
  const merged = new Map<string, ReceiptSegment>()
  for (const segment of existing?.segments ?? []) {
    merged.set(segment.handoverNo, segment)
  }
  for (const segment of acceptedSegments) {
    merged.set(segment.handoverNo, segment)
  }
  for (const segment of contextSegments) {
    const no = segment.handoverNo
    if (merged.has(no)) continue
    const acceptable = segment.exact.find((zone) => zone.acceptable)
    merged.set(no, {
      area: segment.area,
      handoverNo: no,
      handoverId: segment.handoverId,
      giver: segment.giver,
      receiver: segment.receiver,
      outcome: 'pending',
      pendingZoneCode: acceptable?.code,
      pendingZoneName: acceptable?.name,
      note: segment.duplicate ? `存在 ${segment.exact.length} 个同名登记，需明确选择后再接领` : undefined,
    })
  }

  const receipt: HandoverReceipt = {
    receiptNo,
    handoverNo: anchorNo,
    anchorHandoverId: Number(anchorId),
    giver: String(anchor[GIVER_FIELD] ?? ''),
    receiver: String(anchor[RECEIVER_FIELD] ?? ''),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    version: (existing?.version ?? 0) + 1,
    segments: [...merged.values()],
  }
  saveReceiptRecord(receipt)

  // 把回执编号补到本次办结的行上
  nextHandovers = nextHandovers.map((row) => {
    if (!updates.has(Number(row.id))) return row
    return { ...row, 回执编号: receiptNo }
  })
  saveRows(HANDOVER_MODULE, nextHandovers)

  emitDataChanged()
  return {
    ok: true,
    message: `交接已确认，回执 ${receiptNo} 已生成`,
    receipt,
    check: reconcileHandover(anchorId) ?? undefined,
  }
}
