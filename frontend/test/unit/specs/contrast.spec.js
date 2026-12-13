import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync(new URL('../../../src/assets/css/main.css', import.meta.url), 'utf8')

function palette (selector) {
  const block = css.split(selector + ' {')[1].split('}')[0]
  return Object.fromEntries([...block.matchAll(/--([\w-]+): ([^;]+);/g)]
    .map(([, name, value]) => [name, value]))
}

function rgb (colors, name) {
  const value = colors[name]
  const reference = /^var\(--([\w-]+)\)$/.exec(value)
  if (reference) return rgb(colors, reference[1])
  assert.match(value, /^#[\da-f]{6}$/i, name)
  return value.slice(1).match(/../g).map(pair => parseInt(pair, 16))
}

function luminance (rgb) {
  const [r, g, b] = rgb.map(channel => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

for (const selector of [':root', ':root.dark-theme']) {
  test(selector + ' text and control contrast', () => {
    const colors = { ...palette(':root'), ...palette(selector) }
    function check (foreground, background, minimum = 4.5) {
      const a = luminance(rgb(colors, foreground))
      const b = luminance(rgb(colors, background))
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      assert.ok(ratio >= minimum, foreground + ' on ' + background + ' measured ' + ratio)
    }

    for (const surface of ['surface', 'background-color-primary', 'background-color-secondary', 'contact-hover', 'accent-color', 'chat-you', 'chat-background', 'editor-background']) {
      for (const text of ['text-primary-color', 'text-secondary', 'text-tertiary', 'link-text', 'destructive', 'success', 'warning']) {
        check(text, surface)
      }
      check('control-border', surface, 3)
    }
    check('text-on-chat-me', 'chat-me')
    check('progress-fill', 'chat-you', 3)
    check('text-primary-color', 'contact-highlighted')
    check('accent', 'contact-highlighted', 3)
    check('text-primary-color', 'accent-soft')
    check('link-text', 'accent-soft')
    check('text-primary-color', 'contact-list')
    for (const fill of ['accent', 'accent-pressed']) {
      check('text-on-accent', fill)
    }
  })
}
