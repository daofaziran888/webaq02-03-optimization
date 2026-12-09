<template>
  <section class="handover-desk" data-testid="handover-desk" aria-label="外业交接归属核对台">
    <div class="desk-bar" data-testid="handover-check-dock">
      <div class="desk-identity">
        <span class="desk-kicker">外业交接 · 归属核对台</span>
        <template v-if="check">
          <strong class="desk-title" data-testid="selected-handover">
            {{ check.handoverNo }}　{{ check.area }}
          </strong>
          <span class="desk-parties" data-testid="selected-parties">
            {{ check.anchor.giver }} 交出 → {{ check.anchor.receiver }} 接手
            （交接单状态：{{ check.anchor.status }}）
          </span>
        </template>
        <span v-else class="desk-hint">
          查询「北岭-2」后会自动带出所选交接；也可点击台账行内的「核对归属」。
        </span>
      </div>
      <div class="desk-actions">
        <button type="button" class="btn primary desk-entry" data-testid="zone-check-entry" @click="openCheck">
          归属核对
        </button>
        <button type="button" class="btn" data-testid="recheck-entry" @click="recheck">
          重新核对
        </button>
      </div>
    </div>

    <div v-if="check" class="desk-body" data-testid="zone-check-panel">
      <!-- 同名登记冲突：必须人工明确选择，不能沿用旧结果 -->
      <div v-if="check.anchor.duplicate" class="conflict-banner" data-testid="duplicate-warning" role="alert">
        <strong>检测到 {{ check.anchor.exact.length }} 个同名测区登记「{{ check.area }}」：</strong>
        <span v-for="zone in check.anchor.exact" :key="`warn-${zone.id}`" class="conflict-chip">
          {{ zone.code }}（{{ zone.status }}）
        </span>
        <span class="conflict-tip">请逐笔核对登记号后明确选择本次接领的登记；系统不会沿用上次核对结果替新登记确认。</span>
      </div>

      <!-- 精确同名登记 -->
      <div class="candidate-group">
        <h4 class="group-title">
          同名登记（按交接区域精确匹配）
          <span class="group-count">{{ check.anchor.exact.length }} 笔</span>
        </h4>
        <div
          v-for="zone in check.anchor.exact"
          :key="zone.id"
          class="candidate-card"
          :class="{ selected: chosenZoneId === zone.id, unavailable: !zone.acceptable }"
          :data-testid="`zone-candidate-${zone.id}`"
        >
          <label class="candidate-main">
            <input
              type="radio"
              name="anchor-zone"
              :value="zone.id"
              v-model.number="chosenZoneId"
              :disabled="!zone.acceptable"
              :data-testid="`zone-radio-${zone.id}`"
            />
            <span class="zone-name">{{ zone.name }}</span>
            <span class="zone-code" :data-testid="`zone-code-${zone.id}`">{{ zone.code }}</span>
            <span class="status-tag" :class="statusClass(zone.status)">{{ zone.status }}</span>
            <span v-if="zone.acceptable" class="eligible-tag">已核对 · 可接领</span>
            <span v-else class="blocked-tag">未核对/已撤回 · 不可接领</span>
            <span class="zone-owner">负责人：{{ zone.owner || '—' }}</span>
          </label>
          <button
            type="button"
            class="btn small"
            :data-testid="`choose-zone-${zone.id}`"
            :disabled="!zone.acceptable"
            @click="chooseZone(zone.id)"
          >
            选择此登记
          </button>
        </div>
        <p v-if="check.anchor.exact.length === 0" class="inline-warn" data-testid="no-exact-zone">
          没有与「{{ check.area }}」完全同名的测区登记，不能确认交接。
        </p>
      </div>

      <!-- 近名登记：只提示，不自动归属 -->
      <div v-if="check.anchor.near.length" class="candidate-group near-group" data-testid="near-candidates">
        <h4 class="group-title">
          名称接近但不同名（不会自动归属到本单）
          <span class="group-count">{{ check.anchor.near.length }} 笔</span>
        </h4>
        <div
          v-for="zone in check.anchor.near"
          :key="zone.id"
          class="candidate-card near-card"
          :data-testid="`near-zone-${zone.id}`"
        >
          <span class="zone-name">{{ zone.name }}</span>
          <span class="zone-code">{{ zone.code }}</span>
          <span class="status-tag" :class="statusClass(zone.status)">{{ zone.status }}</span>
          <span class="near-note">与「{{ check.area }}」名称接近，仅供人工辨别</span>
        </div>
      </div>

      <!-- 同批段 + 其他当前可办段 -->
      <div class="segment-group">
        <h4 class="group-title">同批交接段与当前可办段（重新核对后可从原交接找到实际可办的段）</h4>
        <div
          v-for="segment in check.batch"
          :key="`batch-${segment.handoverId}`"
          class="segment-card"
          :data-testid="`segment-${segment.handoverId}`"
        >
          <div class="segment-info">
            <strong>{{ segment.area }}</strong>
            <span class="segment-no">单号 {{ segment.handoverNo }}</span>
            <span class="segment-parties">{{ segment.giver }} → {{ segment.receiver }}</span>
            <span class="status-tag" :class="statusClass(segment.status)">{{ segment.status }}</span>
            <span v-if="segment.duplicate" class="blocked-tag">同名登记 {{ segment.exact.length }} 笔需选择</span>
            <span v-else-if="segment.actionable" class="eligible-tag">
              已核对登记：{{ segment.exact[0]?.code }}（{{ segment.exact[0]?.name }}）
            </span>
            <span v-else class="blocked-tag">当前没有可接领的已确认登记</span>
          </div>
          <button
            v-if="segment.actionable"
            type="button"
            class="btn small primary"
            :data-testid="`accept-segment-${segment.handoverId}`"
            @click="acceptSegment(segment)"
          >
            接领该段
          </button>
          <button
            v-else
            type="button"
            class="btn small"
            :data-testid="`locate-segment-${segment.handoverId}`"
            @click="locateSegment(segment.handoverId)"
          >
            核对该段
          </button>
        </div>

        <div
          v-for="segment in check.actionableOthers"
          :key="`other-${segment.handoverId}`"
          class="segment-card segment-other"
          :data-testid="`other-segment-${segment.handoverId}`"
        >
          <div class="segment-info">
            <strong>{{ segment.area }}</strong>
            <span class="segment-no">单号 {{ segment.handoverNo }}</span>
            <span class="segment-parties">{{ segment.giver }} → {{ segment.receiver }}</span>
            <span class="status-tag" :class="statusClass(segment.status)">{{ segment.status }}</span>
            <span class="eligible-tag">当前可接领登记：{{ segment.exact[0]?.code }}</span>
          </div>
          <div class="segment-actions">
            <button
              type="button"
              class="btn small"
              :data-testid="`locate-other-${segment.handoverId}`"
              @click="locateSegment(segment.handoverId)"
            >
              核对该段
            </button>
            <button
              type="button"
              class="btn small primary"
              :data-testid="`accept-other-segment-${segment.handoverId}`"
              @click="acceptSegment(segment)"
            >
              接领该段
            </button>
          </div>
        </div>
        <p v-if="check.batch.length === 0 && check.actionableOthers.length === 0" class="inline-muted">
          暂未发现同批或其他仍符合接领条件的段。
        </p>
      </div>

      <div class="confirm-bar">
        <button
          type="button"
          class="btn primary confirm-btn"
          data-testid="confirm-handover"
          :disabled="busy || chosenZoneId === null"
          @click="confirmAnchor"
        >
          {{ busy ? '确认中…' : '确认交接并生成回执' }}
        </button>
        <span class="confirm-hint" data-testid="confirm-hint">
          {{ chosenZoneId === null
            ? (check.anchor.duplicate ? '存在同名登记，请先选择本次实际接领的登记号' : '请先选择测区登记')
            : `将按登记号 ${chosenZoneCode} 确认「${check.area}」交接` }}
        </span>
      </div>
      <p v-if="message" class="desk-message" :class="message.ok ? 'ok' : 'error'" data-testid="check-message" role="status">
        {{ message.text }}
      </p>
    </div>

    <!-- 回执查询与回执呈现 -->
    <div class="receipt-block" data-testid="receipt-block">
      <form class="receipt-form" @submit.prevent="submitLookup">
        <input
          v-model="receiptQuery"
          class="receipt-input"
          data-testid="receipt-query"
          placeholder="按原交接单号查回执，如 HAND-A"
          aria-label="按原交接单号查询回执"
        />
        <button type="submit" class="btn" data-testid="receipt-search">查询回执</button>
      </form>

      <article v-if="receipt" class="receipt-card" data-testid="receipt-card">
        <header class="receipt-head">
          <h4>交接回执 <span class="receipt-no" data-testid="receipt-no">{{ receipt.receiptNo }}</span></h4>
          <span class="receipt-time">{{ receipt.updatedAt }}</span>
        </header>
        <p class="receipt-line">
          原交接单号：<b data-testid="receipt-handover-no">{{ receipt.handoverNo }}</b>
          ；交出人：<b data-testid="receipt-giver">{{ receipt.giver }}</b>
          ；接手人：<b data-testid="receipt-receiver">{{ receipt.receiver }}</b>
        </p>
        <p class="receipt-summary" data-testid="receipt-summary">{{ receiptSummary(receipt) }}</p>
        <ul class="receipt-segments">
          <li
            v-for="segment in receipt.segments"
            :key="`${segment.handoverNo}-${segment.area}`"
            class="receipt-segment"
            :class="segment.outcome"
            :data-testid="`receipt-segment-${segment.handoverNo}`"
          >
            <span class="rs-area">{{ segment.area }}（{{ segment.handoverNo }}）</span>
            <b class="rs-outcome" :data-testid="`receipt-outcome-${segment.handoverNo}`">
              {{ segment.outcome === 'accepted' ? '本次已接手' : '仍待办' }}
            </b>
            <span v-if="segment.outcome === 'accepted' && segment.zoneCode" class="rs-zone">
              核对登记号：<b :data-testid="`receipt-zone-${segment.handoverNo}`">{{ segment.zoneCode }}</b>
              （{{ segment.zoneName }}<template v-if="segment.zoneStatus">，{{ segment.zoneStatus }}</template>）
            </span>
            <span v-else-if="segment.pendingZoneCode" class="rs-zone pending">
              当前仍可接领登记：<b>{{ segment.pendingZoneCode }}</b>（{{ segment.pendingZoneName }}）
            </span>
            <span v-if="segment.note" class="rs-note">{{ segment.note }}</span>
          </li>
        </ul>
        <div class="receipt-actions">
          <button type="button" class="btn" data-testid="receipt-recheck" @click="recheckReceipt">
            重新核对北岭-2 / 原交接
          </button>
          <button type="button" class="btn ghost" data-testid="receipt-copy" @click="copyReceipt">
            复制回执文本
          </button>
          <span v-if="copyHint" class="copy-hint" data-testid="receipt-copy-hint">{{ copyHint }}</span>
        </div>
      </article>
      <p v-else-if="lookupDone" class="empty-state receipt-empty" data-testid="receipt-empty">
        未找到单号「{{ receiptQuery }}」的交接回执；请确认原交接单号是否正确。
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { listRows } from '@/data/local-store'
import { receiptStorageKey } from '@/data/receipt-store'
import type { HandoverReceipt, ReceiptSegment } from '@/data/receipt-store'
import { storageKey } from '@/data/local-store'
import { useHandoverSelection } from '@/composables/useHandoverSelection'
import {
  backfillHistoricalReceipts,
  confirmHandoverAcceptance,
  lookupReceiptByNo,
  pickAnchorId,
  reconcileHandover,
} from '@/domain/handover-check'
import type { HandoverCheck, SegmentCheck } from '@/domain/handover-check'

const { selectedHandoverId, handoverCheckNonce, selectHandover, bumpHandoverData } = useHandoverSelection()

const check = ref<HandoverCheck | null>(null)
const chosenZoneId = ref<number | null>(null)
const busy = ref(false)
const message = ref<{ ok: boolean; text: string } | null>(null)
const receipt = ref<HandoverReceipt | null>(null)
const receiptQuery = ref('')
const lookupDone = ref(false)
const copyHint = ref('')

const chosenZoneCode = computed(() => {
  if (!check.value || chosenZoneId.value === null) return ''
  return check.value.anchor.exact.find((zone) => zone.id === chosenZoneId.value)?.code ?? ''
})

function statusClass(status: string): string {
  if (status === '已确认') return 'tag-confirmed'
  if (status === '已撤回') return 'tag-withdrawn'
  if (status === '待确认') return 'tag-pending'
  return 'tag-draft'
}

function receiptSummary(value: HandoverReceipt): string {
  return value.segments
    .map((segment) => {
      const state = segment.outcome === 'accepted' ? '本次已接手' : '仍待办'
      const code = segment.outcome === 'accepted' ? segment.zoneCode : segment.pendingZoneCode
      return code ? `${segment.area}：${state}（登记号 ${code}）` : `${segment.area}：${state}`
    })
    .join('；')
}

function applyCheck(next: HandoverCheck | null): void {
  check.value = next
  message.value = null
  if (!next) {
    chosenZoneId.value = null
    return
  }
  // 冲突时不预选任何登记，强制人工明确选择；唯一可接领精确登记时给出预选
  chosenZoneId.value = next.anchor.duplicate ? null : next.anchor.suggestedZoneId
  const existing = lookupReceiptByNo(next.handoverNo)
  receipt.value = existing
  receiptQuery.value = next.handoverNo
  lookupDone.value = false
}

function loadCheck(): void {
  const id = selectedHandoverId.value
  if (id === null) {
    check.value = null
    receipt.value = null
    return
  }
  applyCheck(reconcileHandover(id))
}

function autoPickAndLoad(): void {
  const id = pickAnchorId(listRows('handover'))
  if (id !== null) {
    selectHandover(id)
  } else {
    loadCheck()
  }
}

function openCheck(): void {
  if (selectedHandoverId.value === null) {
    autoPickAndLoad()
  } else {
    loadCheck()
  }
}

function recheck(): void {
  loadCheck()
}

function chooseZone(zoneId: number): void {
  chosenZoneId.value = zoneId
  message.value = null
}

function locateSegment(handoverId: number): void {
  selectHandover(handoverId)
  // 行内/卡片触发后把核对台带回文档顶部，保证入口位置始终容易核对
  if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
}

async function confirmAnchor(): Promise<void> {
  if (!check.value || chosenZoneId.value === null) {
    message.value = { ok: false, text: '请先在同名登记中明确选择本次实际接领的测区登记。' }
    return
  }
  busy.value = true
  try {
    // 回执只聚合锚点单与「同批段」（同一交出/接手双方或显式批次）；
    // 其他待办段在下方单独核对/接领，不自动并入本回执，避免误关联。
    const result = confirmHandoverAcceptance(check.value.anchorId, [
      { handoverId: check.value.anchorId, zoneId: chosenZoneId.value },
    ])
    if (!result.ok) {
      message.value = { ok: false, text: result.message }
      return
    }
    message.value = { ok: true, text: result.message }
    if (result.receipt) receipt.value = result.receipt
    if (result.check) applyCheckAfterConfirm(result.check, chosenZoneId.value)
    bumpHandoverData()
  } finally {
    busy.value = false
  }
}

function applyCheckAfterConfirm(next: HandoverCheck, chosen: number): void {
  check.value = next
  // 保留用户刚刚明确选择的登记；冲突仍在时也不偷偷改选
  chosenZoneId.value = chosen
}

function acceptSegment(segment: SegmentCheck): void {
  if (!check.value) return
  const zone =
    segment.exact.find((candidate) => candidate.id === segment.suggestedZoneId) ??
    segment.exact.find((candidate) => candidate.acceptable)
  if (!zone) {
    message.value = {
      ok: false,
      text: `「${segment.area}」当前没有已核对确认的同名登记，无法接领，请先重新核对。`,
    }
    return
  }
  busy.value = true
  try {
    const result = confirmHandoverAcceptance(check.value.anchorId, [
      { handoverId: segment.handoverId, zoneId: zone.id },
    ])
    if (!result.ok) {
      message.value = { ok: false, text: result.message }
      return
    }
    message.value = { ok: true, text: result.message }
    if (result.receipt) receipt.value = result.receipt
    if (result.check) applyCheckAfterConfirm(result.check, chosenZoneId.value ?? zone.id)
    bumpHandoverData()
  } finally {
    busy.value = false
  }
}

function submitLookup(): void {
  const value = receiptQuery.value.trim()
  if (!value) {
    receipt.value = null
    lookupDone.value = false
    return
  }
  receipt.value = lookupReceiptByNo(value)
  lookupDone.value = true
  copyHint.value = ''
}

function recheckReceipt(): void {
  if (!receipt.value) return
  selectHandover(receipt.value.anchorHandoverId)
  if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
}

async function copyReceipt(): Promise<void> {
  if (!receipt.value) return
  const text = [
    `交接回执 ${receipt.value.receiptNo}`,
    `原交接单号：${receipt.value.handoverNo}`,
    `交出人：${receipt.value.giver}　接手人：${receipt.value.receiver}`,
    `时间：${receipt.value.updatedAt}`,
    ...receipt.value.segments.map((segment: ReceiptSegment) =>
      segment.outcome === 'accepted'
        ? `${segment.area}（${segment.handoverNo}）：本次已接手，登记号 ${segment.zoneCode ?? ''}（${segment.zoneName ?? ''}）`
        : `${segment.area}（${segment.handoverNo}）：仍待办${segment.pendingZoneCode ? `，当前可接领登记 ${segment.pendingZoneCode}` : ''}`,
    ),
  ].join('\n')
  try {
    await navigator.clipboard.writeText(text)
    copyHint.value = '回执文本已复制'
  } catch {
    copyHint.value = '复制失败，请直接选择回执文本'
  }
}

function onStorageChange(event: StorageEvent): void {
  if (event.key === storageKey() || event.key === receiptStorageKey()) {
    loadCheck()
  }
}

function onDataChanged(): void {
  loadCheck()
}

watch([selectedHandoverId, handoverCheckNonce], () => {
  loadCheck()
})

onMounted(() => {
  // 历史已完成交接先补录不可变回执快照（必须在别的标签页撤回之前的初始状态下）
  try {
    backfillHistoricalReceipts()
  } catch {
    // 补录失败不应阻塞核对台
  }
  if (selectedHandoverId.value === null) {
    autoPickAndLoad()
  } else {
    loadCheck()
  }
  window.addEventListener('storage', onStorageChange)
  window.addEventListener('handover-data-changed', onDataChanged)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorageChange)
  window.removeEventListener('handover-data-changed', onDataChanged)
})
</script>
