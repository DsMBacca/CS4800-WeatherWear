export const COMPARISON_PAGE_SIZE = 3
export const WARDROBE_PREVIEW_COUNT = 2

export function pageEntries(items, { page = 0, pageSize = COMPARISON_PAGE_SIZE, showAll = false } = {}) {
  const list = Array.isArray(items) ? items : []
  const size = Math.max(1, pageSize)
  const pageCount = Math.max(1, Math.ceil(list.length / size) || 1)
  const safePage = Math.min(Math.max(0, page), pageCount - 1)
  const visible = showAll ? list : list.slice(safePage * size, safePage * size + size)

  return {
    items: visible,
    page: showAll ? 0 : safePage,
    pageCount,
    total: list.length,
    canPrevious: !showAll && safePage > 0,
    canNext: !showAll && safePage < pageCount - 1,
    showAll: Boolean(showAll) && list.length > size,
  }
}

export function previewEntries(items, { limit = WARDROBE_PREVIEW_COUNT, expanded = false } = {}) {
  const list = Array.isArray(items) ? items : []
  const size = Math.max(1, limit)
  const visible = expanded || list.length <= size ? list : list.slice(0, size)

  return {
    items: visible,
    hiddenCount: list.length - visible.length,
    canExpand: list.length > size,
  }
}
