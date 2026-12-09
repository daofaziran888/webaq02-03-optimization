import { ref } from 'vue'

/**
 * 外业交接页的选中状态在「共享工作台表格行」和「顶部归属核对台」之间共享。
 * 路由按模块 key 复用同一个 WorkbenchView 实例，这里用模块级单例即可。
 */
const selectedHandoverId = ref<number | null>(null)
/** 每次请求核对 +1，即使重复点击同一行也能让核对台重新读盘刷新 */
const handoverCheckNonce = ref(0)
/** 交接数据被确认动作改写后 +1，通知工作台表格重新加载 */
const handoverDataTick = ref(0)

export function useHandoverSelection() {
  function selectHandover(id: number | null): void {
    selectedHandoverId.value = id
    handoverCheckNonce.value += 1
  }

  function requestHandoverCheck(id: number): void {
    selectHandover(id)
  }

  function bumpHandoverData(): void {
    handoverDataTick.value += 1
  }

  return {
    selectedHandoverId,
    handoverCheckNonce,
    handoverDataTick,
    selectHandover,
    requestHandoverCheck,
    bumpHandoverData,
  }
}
