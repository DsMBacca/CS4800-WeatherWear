import assert from 'node:assert/strict'
import test from 'node:test'
import { pageEntries, previewEntries } from '../src/utils/sectionPaging.js'

const comparisons = ['a', 'b', 'c', 'd', 'e']

test('shows three saved comparisons at a time and can view all', () => {
  const first = pageEntries(comparisons, { page: 0 })
  assert.deepEqual(first.items, ['a', 'b', 'c'])
  assert.equal(first.canPrevious, false)
  assert.equal(first.canNext, true)

  const next = pageEntries(comparisons, { page: 1 })
  assert.deepEqual(next.items, ['d', 'e'])
  assert.equal(next.canPrevious, true)
  assert.equal(next.canNext, false)

  const all = pageEntries(comparisons, { page: 1, showAll: true })
  assert.deepEqual(all.items, comparisons)
  assert.equal(all.canPrevious, false)
  assert.equal(all.canNext, false)
})

test('limits wardrobe items until the category is expanded', () => {
  const items = ['hoodie', 'tee', 'coat']
  const preview = previewEntries(items)
  assert.deepEqual(preview.items, ['hoodie', 'tee'])
  assert.equal(preview.hiddenCount, 1)
  assert.equal(preview.canExpand, true)

  const expanded = previewEntries(items, { expanded: true })
  assert.deepEqual(expanded.items, items)
  assert.equal(expanded.hiddenCount, 0)

  const shortList = previewEntries(['hat'])
  assert.deepEqual(shortList.items, ['hat'])
  assert.equal(shortList.canExpand, false)
})
