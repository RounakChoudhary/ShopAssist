import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AssistantMarkdown } from './assistant-markdown.ts'

function renderReply(markdown) {
  return renderToStaticMarkup(React.createElement(AssistantMarkdown, { content: markdown }))
}

test('renders model markdown headings, emphasis, and GFM tables as semantic markup', () => {
  const html = renderReply([
    '### Laptop picks',
    '',
    '| Model | Price |',
    '| --- | ---: |',
    '| **Aero 14** | $1,099 |',
  ].join('\n'))

  assert.match(html, /<h3>Laptop picks<\/h3>/)
  assert.match(html, /<strong>Aero 14<\/strong>/)
  assert.match(html, /<div class="markdown-table-wrap"><table>/)
  assert.match(html, /<th>Model<\/th>/)
  assert.doesNotMatch(html, /\| ---/)
})

test('formats a complete recommendation-style reply with headings, emphasis, and GFM tables', () => {
  const html = renderReply([
    "### Let’s Find the Perfect Work & Travel Laptop for You",
    '',
    "To narrow it down, I’ll need a few quick details:",
    '',
    '| What I’m looking for | Why it matters | Example questions |',
    '| --- | --- | --- |',
    '| **Budget** | Keeps the options realistic | “I’d like to stay under $1,200.” |',
    '| **Operating System** | Windows, macOS, or Chrome OS? | “I’m comfortable with Windows 11.” |',
  ].join('\n'))

  assert.match(html, /<h3>Let’s Find the Perfect Work &amp; Travel Laptop for You<\/h3>/)
  assert.match(html, /<strong>Budget<\/strong>/)
  assert.match(html, /<table>/)
  assert.match(html, /<th>What I’m looking for<\/th>/)
  assert.doesNotMatch(html, /\| ---/)
})

test('renders Markdown wrapped in an outer markdown code fence instead of showing fence syntax', () => {
  const html = renderReply('```markdown\n### A heading\n\n**Bold**\n```')
  assert.match(html, /<h3>A heading<\/h3>/)
  assert.match(html, /<strong>Bold<\/strong>/)
  assert.doesNotMatch(html, /```/)
})

test('does not render remote Markdown images or interpret raw HTML', () => {
  const image = renderReply('![product](https://example.invalid/pixel)')
  const rawHtml = renderReply('<img src="https://example.invalid/pixel" onerror="alert(1)">')
  assert.doesNotMatch(image, /<img/)
  assert.doesNotMatch(rawHtml, /<img[^>]*onerror/)
})
