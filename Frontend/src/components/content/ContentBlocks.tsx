import type { ReactNode } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import type { ContentBlock } from '@/content/blog';
import { cn } from '@/lib/utils';

/**
 * Renders inline `code` spans from backtick-delimited text.
 *
 * Content is never interpreted as HTML — this splits on backticks and emits
 * React elements, so post and documentation text cannot introduce markup.
 */
function InlineText({ text }: { text: string }) {
  const parts = text.split('`');

  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <code
            key={index}
            className="rounded border border-border bg-surface-elevated/70 px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
          >
            {part}
          </code>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

function Callout({
  tone,
  title,
  text,
}: {
  tone: 'info' | 'warning';
  title: string;
  text: string;
}) {
  const Icon = tone === 'warning' ? AlertTriangle : Info;

  return (
    <div
      className={cn(
        'rounded-2xl border p-5',
        tone === 'warning'
          ? 'border-warning/35 bg-warning-container'
          : 'border-primary/30 bg-primary/5'
      )}
    >
      <div className="flex items-start gap-3">
        <Icon
          className={cn(
            'mt-0.5 h-4 w-4 shrink-0',
            tone === 'warning' ? 'text-warning' : 'text-primary'
          )}
          aria-hidden="true"
        />
        <div>
          <p
            className={cn(
              'font-medium',
              tone === 'warning' ? 'text-warning' : 'text-primary'
            )}
          >
            {title}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-secondary">
            <InlineText text={text} />
          </p>
        </div>
      </div>
    </div>
  );
}

export function ContentBlocks({ blocks }: { blocks: ContentBlock[] }) {
  const rendered: ReactNode[] = [];

  blocks.forEach((block, index) => {
    switch (block.type) {
      case 'heading':
        rendered.push(
          <h2
            key={index}
            className="mt-12 scroll-mt-32 font-display text-2xl font-bold tracking-tight text-on-surface first:mt-0"
          >
            {block.text}
          </h2>
        );
        break;

      case 'paragraph':
        rendered.push(
          <p key={index} className="mt-5 leading-relaxed text-secondary">
            <InlineText text={block.text} />
          </p>
        );
        break;

      case 'list': {
        const items = block.items.map((item, itemIndex) =>
          block.ordered ? (
            <li
              key={itemIndex}
              className="flex items-start gap-3 text-secondary"
            >
              <span
                className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[0.7rem] font-semibold text-primary"
                aria-hidden="true"
              >
                {itemIndex + 1}
              </span>
              <span className="leading-relaxed">
                <InlineText text={item} />
              </span>
            </li>
          ) : (
            <li key={itemIndex} className="flex items-start gap-3">
              <span
                className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                aria-hidden="true"
              />
              <span className="leading-relaxed text-secondary">
                <InlineText text={item} />
              </span>
            </li>
          )
        );

        rendered.push(
          block.ordered ? (
            <ol key={index} className="mt-5 space-y-2.5">
              {items}
            </ol>
          ) : (
            <ul key={index} className="mt-5 space-y-2.5">
              {items}
            </ul>
          )
        );
        break;
      }

      case 'code':
        rendered.push(
          <pre
            key={index}
            className="mt-5 overflow-x-auto rounded-2xl border border-border bg-surface-container-lowest p-4 font-mono text-xs leading-relaxed text-foreground"
          >
            <code>{block.code}</code>
          </pre>
        );
        break;

      case 'callout':
        rendered.push(
          <div key={index} className="mt-6">
            <Callout tone={block.tone} title={block.title} text={block.text} />
          </div>
        );
        break;

      case 'table':
        rendered.push(
          <div
            key={index}
            className="mt-6 overflow-x-auto rounded-2xl border border-border"
          >
            <table className="w-full min-w-[520px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-elevated/50">
                  {block.headers.map((header) => (
                    <th
                      key={header}
                      scope="col"
                      className="px-4 py-3 font-semibold text-on-surface"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr
                    key={rowIndex}
                    className="border-b border-border last:border-0"
                  >
                    {row.map((cell, cellIndex) => (
                      <td
                        key={cellIndex}
                        className="px-4 py-3 align-top leading-relaxed text-secondary"
                      >
                        <InlineText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        break;
    }
  });

  return <div>{rendered}</div>;
}
