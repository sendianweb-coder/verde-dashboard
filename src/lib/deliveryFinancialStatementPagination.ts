export function statementBlockFits(bottom: number, pageBottom: number) {
  // Fractional CSS pixels can differ slightly between flex and table layout.
  return bottom <= pageBottom + 0.5
}

/** Build measured A4 pages synchronously before opening the browser print dialog. */
export function paginateDeliveryFinancialStatement() {
  const source = document.getElementById('delivery-financial-statement-print-content')
  if (!source) throw new Error('Financial statement is unavailable.')
  const mediaRules: CSSMediaRule[] = []
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSMediaRule && rule.conditionText === 'print') mediaRules.push(rule)
      }
    } catch {
      // Cross-origin stylesheets cannot be inspected; statement styles are local.
    }
  }
  if (!mediaRules.length) throw new Error('Financial statement print styles are unavailable.')

  const output = source.cloneNode(false) as HTMLElement
  output.dataset.paginated = 'true'
  const originalId = source.id
  source.removeAttribute('id')
  document.body.append(output)
  const cleanup = () => {
    output.remove()
    source.id = originalId
  }
  let page: HTMLElement
  let table: HTMLTableElement | null = null
  const newPage = () => {
    page = document.createElement('div')
    page.className = 'dfs-page'
    output.append(page)
    table = null
  }
  const fits = (element: HTMLElement) => {
    const padding = Number.parseFloat(getComputedStyle(page).paddingBottom)
    return statementBlockFits(element.getBoundingClientRect().bottom, page.getBoundingClientRect().bottom - padding)
  }
  const appendBlock = (element: HTMLElement) => {
    page.append(element)
    if (!fits(element)) {
      element.remove()
      if (page.childElementCount) newPage()
      page.append(element)
      if (!fits(element)) throw new Error('A statement section is too tall for A4. Shorten its notes or item description before printing.')
    }
  }
  const clone = (element: Element) => element.cloneNode(true) as HTMLElement
  try {
    // Use the very same print rules for measurement and the actual print output.
    for (const rule of mediaRules) rule.media.mediaText = 'all'
    newPage()
    for (const child of source.children) {
      if (child.classList.contains('dfs-signatures')) continue
      const sourceTable = child.querySelector('table')
      if (sourceTable) {
        const heading = child.querySelector('h2')
        if (heading) appendBlock(clone(heading))
        const makeTable = () => {
          const next = sourceTable.cloneNode(false) as HTMLTableElement
          if (sourceTable.tHead) next.append(sourceTable.tHead.cloneNode(true))
          next.createTBody()
          page.append(next)
          table = next
          return next
        }
        for (const row of sourceTable.querySelectorAll('tbody > tr')) {
          let target = table ?? makeTable()
          const nextRow = clone(row)
          target.tBodies[0].append(nextRow)
          if (!fits(target)) {
            nextRow.remove()
            if (!target.tBodies[0].children.length) target.remove()
            newPage()
            target = makeTable()
            target.tBodies[0].append(nextRow)
            if (!fits(target)) throw new Error('An item description is too tall for an A4 page.')
          }
        }
        for (const detail of child.children) {
          if (detail !== heading && detail !== sourceTable) appendBlock(clone(detail))
        }
      } else appendBlock(clone(child))
    }
    const signatures = source.querySelector('.dfs-signatures')
    if (signatures) appendBlock(clone(signatures))
  } catch (error) {
    cleanup()
    throw error
  } finally {
    for (const rule of mediaRules) rule.media.mediaText = 'print'
  }
  return cleanup
}
