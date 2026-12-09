<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <HandoverDesk v-if="meta.key === 'handover'" />

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" aria-label="重置条件（清空查询条件）" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-if="meta.key === 'handover'"
              class="link check-link"
              type="button"
              :data-testid="`check-zone-${row.id}`"
              @click="openHandoverCheck(row)"
            >
              核对归属
            </button>
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="onRowAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <details class="cross-module-panel" data-testid="cross-module-panel" :open="showCrossModule">
      <summary class="cross-module-toggle" @click.prevent="toggleCrossModule">
        跨模块数据流分析（{{ relevantFlows.length }} 组关联）
        <span class="toggle-indicator">{{ showCrossModule ? '收起' : '展开' }}</span>
      </summary>
      <div v-if="showCrossModule" class="cross-module-body">
        <div v-if="relevantFlows.length === 0" class="empty-state">
          当前模块暂无跨模块数据流关联
        </div>
        <div v-for="flow in relevantFlows" :key="flow.id" class="flow-card">
          <div class="flow-card-header">
            <h4>{{ flow.name }}</h4>
            <span class="flow-badge" :class="flow.statusClass">{{ flow.outputCount }} 条输出</span>
          </div>
          <p class="flow-desc">{{ flow.description }}</p>
          <ul class="flow-output-list">
            <li
              v-for="(output, oi) in flow.outputs.slice(0, 5)"
              :key="oi"
              class="flow-output-item"
              :class="`status-${output.status}`"
            >
              <span class="output-dot"></span>
              <span class="output-summary">{{ output.summary }}</span>
              <span class="output-meta">({{ output.sourceModule }}#{{ output.sourceId }} → {{ output.targetModule }}#{{ output.targetId }})</span>
            </li>
          </ul>
          <p v-if="flow.outputs.length > 5" class="flow-more">… 还有 {{ flow.outputs.length - 5 }} 条输出</p>
        </div>
        <button class="btn ghost" data-testid="refresh-cross-module" @click="refreshCrossModule">
          刷新跨模块分析
        </button>
      </div>
    </details>

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { storageKey } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import { executeAllFlows } from '@/domain/cross-module'
import type { CrossModuleFlow } from '@/domain/cross-module'
import { pickAnchorId } from '@/domain/handover-check'
import { useHandoverSelection } from '@/composables/useHandoverSelection'
import HandoverDesk from '@/components/HandoverDesk.vue'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const { selectedHandoverId, handoverDataTick, requestHandoverCheck } = useHandoverSelection()
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const showCrossModule = ref(false)

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

// ----- 跨模块数据流面板 -----
const allFlows = ref<CrossModuleFlow[]>([])

function refreshCrossModule() {
  allFlows.value = executeAllFlows()
}

const relevantFlows = computed(() => {
  return allFlows.value
    .filter(flow => flow.consumer === meta.key || flow.writer === meta.key)
    .map(flow => ({
      ...flow,
      outputCount: flow.outputs.length,
      statusClass:
        flow.outputs.every(o => o.status === 'linked') ? 'all-linked'
        : flow.outputs.some(o => o.status === 'linked') ? 'partial-linked'
        : 'none-linked',
    }))
})

function toggleCrossModule() {
  showCrossModule.value = !showCrossModule.value
  if (showCrossModule.value && allFlows.value.length === 0) {
    refreshCrossModule()
  }
}
// ---------------------------

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

function openHandoverCheck(row: EntryRow) {
  requestHandoverCheck(Number(row.id))
  // 从台账深处点行内核对时，把顶部核对台带回视口，保证核对入口始终容易找到
  if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
}

/**
 * 外业交接的「确认交接」不再直接翻转状态：必须经过归属核对台，
 * 明确选择当前实际登记的测区并生成回执；其余动作（提交确认/撤回记录）保持原流转。
 */
function onRowAction(action: string, row: EntryRow) {
  if (meta.key === 'handover' && action === '确认交接') {
    openHandoverCheck(row)
    return
  }
  void runAction(action, row)
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    if (meta.key === 'handover') {
      const queryArea = filters.value['交接区域']?.trim()
      if (queryArea) {
        // 查询条件变化后自动带出精确同名的待办交接，核对入口立即对应所选单子
        selectedHandoverId.value = pickAnchorId(payload.items, queryArea)
      } else if (selectedHandoverId.value === null) {
        // 首次进入全量台账时给出一个可核对的锚点；清空条件后保留原选择
        selectedHandoverId.value = pickAnchorId(payload.items)
      }
    }
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

function onStorageChange(event: StorageEvent) {
  if (event.key === storageKey()) {
    void reload()
  }
}

watch(handoverDataTick, () => {
  if (meta.key === 'handover') void reload()
})

onMounted(() => {
  void reload()
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorageChange)
  }
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('storage', onStorageChange)
  }
})
</script>
