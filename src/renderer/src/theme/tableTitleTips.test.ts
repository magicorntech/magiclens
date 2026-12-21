// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { installTableTitleTips } from './tableTitleTips'

function over(el: Element, relatedTarget: Element | null = null): void {
  const event = new MouseEvent('pointerover', { bubbles: true, relatedTarget })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  el.dispatchEvent(event)
}

function out(el: Element, relatedTarget: Element | null): void {
  const event = new MouseEvent('pointerout', { bubbles: true, relatedTarget })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  el.dispatchEvent(event)
}

describe('table title tips', () => {
  it('parks the titles of the hovered element and its ancestors, and puts them back on leave', () => {
    installTableTitleTips()
    document.body.innerHTML = `
      <div class="ant-table-wrapper">
        <table><tbody><tr>
          <td id="cell" title="aeo-dashboard-556889d95f-4pklh">
            <span id="text" title="aeo-dashboard-556889d95f-4pklh">aeo-dashboard-556889d95f-4pklh</span>
          </td>
        </tr></tbody></table>
      </div>
      <div id="outside"></div>`
    const cell = document.getElementById('cell')!
    const text = document.getElementById('text')!

    over(text)
    // Neither the text nor the cell around it keeps a native title, so no grey box shows.
    expect(text.hasAttribute('title')).toBe(false)
    expect(cell.hasAttribute('title')).toBe(false)

    out(text, document.getElementById('outside'))
    expect(text.getAttribute('title')).toBe('aeo-dashboard-556889d95f-4pklh')
    expect(cell.getAttribute('title')).toBe('aeo-dashboard-556889d95f-4pklh')
    expect(text.hasAttribute('data-ml-title')).toBe(false)
    expect(cell.hasAttribute('data-ml-title')).toBe(false)
  })
})
