import type { ReactNode } from 'react'

/** Kleiner Markdown-Renderer für Chat-Antworten: Absätze, Listen, Tabellen, **fett**, *kursiv*, `code`. */
function inline(text: string, key: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g)
  return parts.map((p, i) => {
    const k = `${key}-${i}`
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k}>{p.slice(2, -2)}</strong>
    if (/^`[^`]+`$/.test(p)) return <code key={k} className="rounded bg-card2 px-1 text-[0.9em]">{p.slice(1, -1)}</code>
    if (/^(\*[^*]+\*|_[^_]+_)$/.test(p)) return <em key={k}>{p.slice(1, -1)}</em>
    return p
  })
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n')
  const out: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const k = `b${i}`
    if (!line.trim()) {
      i++
      continue
    }
    // Tabelle
    if (line.trim().startsWith('|') && lines[i + 1]?.trim().match(/^\|?[\s:|-]+\|?$/)) {
      const head = cells(line)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      out.push(
        <div key={k} className="-mx-1 overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-ink2">
                {head.map((h, j) => (
                  <th key={j} className="px-1.5 py-1 font-semibold">
                    {inline(h, `${k}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-line/60 last:border-0">
                  {r.map((c, j) => (
                    <td key={j} className="px-1.5 py-1 tabular-nums">
                      {inline(c, `${k}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    // Listen
    const ul = /^\s*[-*•]\s+/
    const ol = /^\s*\d+[.)]\s+/
    if (ul.test(line) || ol.test(line)) {
      const ordered = ol.test(line)
      const re = ordered ? ol : ul
      const items: string[] = []
      while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''))
      const cls = 'space-y-0.5 pl-5 ' + (ordered ? 'list-decimal' : 'list-disc')
      const lis = items.map((t, j) => <li key={j}>{inline(t, `${k}l${j}`)}</li>)
      out.push(ordered ? <ol key={k} className={cls}>{lis}</ol> : <ul key={k} className={cls}>{lis}</ul>)
      continue
    }
    // Überschrift
    const h = line.match(/^#{1,6}\s+(.*)$/)
    if (h) {
      out.push(<p key={k} className="font-semibold">{inline(h[1], k)}</p>)
      i++
      continue
    }
    // Absatz
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !ul.test(lines[i]) && !ol.test(lines[i]) && !lines[i].trim().startsWith('|') && !/^#{1,6}\s/.test(lines[i])) para.push(lines[i++])
    out.push(
      <p key={k}>
        {para.flatMap((t, j) => (j ? [<br key={`${k}br${j}`} />, ...inline(t, `${k}p${j}`)] : inline(t, `${k}p${j}`)))}
      </p>,
    )
  }
  return <div className="space-y-2 leading-relaxed">{out}</div>
}
