/**
 * 外业交接回执持久化。
 *
 * 回执是「确认交接那一刻」的快照：原交接单号、交出/接手人员、每一段实际绑定的
 * 测区登记编号都原样落盘。之后测区被撤回、同名登记新增，都不能改写历史回执，
 * 下一班按原单号仍能核对出当时的接领人和登记号码。
 */

/** 回执中单个交接段的核对结果 */
export interface ReceiptSegment {
  /** 交接区域 / 段名，如 北岭-2、南沟段 */
  area: string
  /** 原交接单号（handover.登记编号），如 HAND-A */
  handoverNo: string
  handoverId: number
  giver: string
  receiver: string
  /** accepted=本次已接手；pending=仍待办 */
  outcome: 'accepted' | 'pending'
  /** 确认时绑定的测区登记 */
  zoneId?: number
  zoneCode?: string
  zoneName?: string
  zoneStatus?: string
  confirmedAt?: string
  /** 仍待办时，当前可接领的登记号（重新核对用） */
  pendingZoneCode?: string
  pendingZoneName?: string
  /** 同名登记冲突等备注 */
  note?: string
}

/** 一笔（或一组同批段）交接的回执 */
export interface HandoverReceipt {
  /** 回执编号 */
  receiptNo: string
  /** 锚点原交接单号 */
  handoverNo: string
  anchorHandoverId: number
  giver: string
  receiver: string
  createdAt: string
  updatedAt: string
  version: number
  /** 回执覆盖的全部段（含已接手与仍待办） */
  segments: ReceiptSegment[]
  /** 由历史已确认交接补录的快照（数据里没有走新确认流程时） */
  backfilled?: boolean
  /** 从行内快照字段推导的历史回执 */
  legacy?: boolean
}

export interface ReceiptBook {
  receipts: HandoverReceipt[]
  /** 任意参与段的交接单号 -> 回执编号，按原单号都能查到同一张回执 */
  index: Record<string, string>
}

const STORAGE_KEY = 'survey-field-desk:handover-receipts-v1'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 随种子数据提供的历史回执：撤回前已完成的 HAND-HIST，当时绑定 ZONE-A、接手人吴工 */
export const SEED_RECEIPT_BOOK: ReceiptBook = {
  receipts: [
    {
      receiptNo: 'RC-HAND-HIST-20261208',
      handoverNo: 'HAND-HIST',
      anchorHandoverId: 399,
      giver: '郑工',
      receiver: '吴工',
      createdAt: '2026-12-08 16:05:00',
      updatedAt: '2026-12-08 16:05:00',
      version: 1,
      segments: [
        {
          area: '北岭-2',
          handoverNo: 'HAND-HIST',
          handoverId: 399,
          giver: '郑工',
          receiver: '吴工',
          outcome: 'accepted',
          zoneId: 102,
          zoneCode: 'ZONE-A',
          zoneName: '北岭-2',
          zoneStatus: '已确认',
          confirmedAt: '2026-12-08 16:05:00',
        },
      ],
    },
  ],
  index: { 'HAND-HIST': 'RC-HAND-HIST-20261208' },
}

let cache: ReceiptBook | null = null

function readStorage(): ReceiptBook {
  const fallback = clone(SEED_RECEIPT_BOOK)
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ReceiptBook>
    return {
      receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
      index: parsed.index && typeof parsed.index === 'object' ? parsed.index : {},
    }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

export function loadReceiptBook(): ReceiptBook {
  if (cache === null) cache = readStorage()
  return cache
}

/** 跨标签页写入后调用，丢弃内存缓存重新读盘 */
export function refreshReceiptBook(): ReceiptBook {
  if (typeof window !== 'undefined' && window.localStorage) {
    cache = readStorage()
  }
  return loadReceiptBook()
}

function persist(book: ReceiptBook): void {
  cache = book
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(book))
  }
}

/** 新增或更新一张回执，并建立所有参与单号的索引 */
export function saveReceiptRecord(receipt: HandoverReceipt): ReceiptBook {
  const book = loadReceiptBook()
  const next: ReceiptBook = {
    receipts: [...book.receipts],
    index: { ...book.index },
  }
  const pos = next.receipts.findIndex((item) => item.receiptNo === receipt.receiptNo)
  if (pos >= 0) next.receipts[pos] = receipt
  else next.receipts.push(receipt)
  next.index[receipt.handoverNo] = receipt.receiptNo
  for (const segment of receipt.segments) {
    next.index[segment.handoverNo] = receipt.receiptNo
  }
  persist(next)
  return next
}

/** 按原交接单号（或回执编号）查回执 */
export function findReceiptByHandoverNo(handoverNo: string): HandoverReceipt | null {
  const key = String(handoverNo ?? '').trim()
  if (!key) return null
  const book = loadReceiptBook()
  const receiptNo = book.index[key]
  if (receiptNo) {
    const found = book.receipts.find((item) => item.receiptNo === receiptNo)
    if (found) return found
  }
  return book.receipts.find((item) => item.receiptNo === key) ?? null
}

export function resetReceipts(): ReceiptBook {
  const fresh = clone(SEED_RECEIPT_BOOK)
  persist(fresh)
  return fresh
}

export function receiptStorageKey(): string {
  return STORAGE_KEY
}

// 别的标签页写了回执存储时，本页缓存作废
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) cache = null
  })
}
