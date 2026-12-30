// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { BrandName } from './BrandName'

afterEach(cleanup)

describe('BrandName', () => {
  it('writes the name with the wordmark class', () => {
    render(<BrandName />)
    const name = screen.getByText('MagicLens')
    expect(name.tagName).toBe('SPAN')
    expect(name.className).toBe('ml-brand-name')
  })

  it('keeps the wordmark class beside the class and style of the place that shows it', () => {
    render(<BrandName className="ml-sidebar-hub__name" style={{ fontSize: 22 }} />)
    const name = screen.getByText('MagicLens')
    expect(name.className).toBe('ml-brand-name ml-sidebar-hub__name')
    expect(name.style.fontSize).toBe('22px')
  })

  it('renders as a heading where the name titles a section', () => {
    render(<BrandName as="h2" />)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('MagicLens')
  })
})
