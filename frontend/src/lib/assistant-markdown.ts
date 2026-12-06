import { createElement } from 'react'
import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

type AssistantMarkdownProps = { content: string }

function normalizeMarkdown(content: string): string {
  const normalized = content.replace(/\r\n?/g, '\n')
  const fenced = normalized.match(/^\s*```(?:markdown|md)\s*\n([\s\S]*?)\n```\s*$/i)
  return fenced ? fenced[1] : normalized
}

const components: Components = {
  table: ({ children }) => createElement(
    'div',
    { className: 'markdown-table-wrap' },
    createElement('table', null, children as ReactNode),
  ),
  img: () => null,
}

export function AssistantMarkdown({ content }: AssistantMarkdownProps) {
  return createElement(ReactMarkdown, {
    remarkPlugins: [remarkGfm],
    components,
    skipHtml: true,
  }, normalizeMarkdown(content))
}
