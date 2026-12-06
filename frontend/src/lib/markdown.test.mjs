import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function renderReply(markdown) {
  return renderToStaticMarkup(React.createElement(ReactMarkdown, {
    remarkPlugins: [remarkGfm],
    components: {
      table: ({ children }) => React.createElement('div', { className: 'markdown-table-wrap' }, React.createElement('table', null, children)),
      img: () => null,
    },
    children: markdown,
  }))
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

test('does not render remote Markdown images or interpret raw HTML', () => {
  const image = renderReply('![product](https://example.invalid/pixel)')
  const rawHtml = renderReply('<img src="https://example.invalid/pixel" onerror="alert(1)">')
  assert.doesNotMatch(image, /<img/)
  assert.doesNotMatch(rawHtml, /<img[^>]*onerror/)
})
