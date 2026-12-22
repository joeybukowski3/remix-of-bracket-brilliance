import { Fragment } from "react";
import { parseBreakdown, type Inline } from "@/lib/chat/breakdownText";

function InlineText({ content }: { content: Inline[] }) {
  return (
    <>
      {content.map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="text-[#1d4ed8] underline">
            {part.text}
          </a>
        ) : part.bold ? (
          <strong key={i} className="font-bold">{part.text}</strong>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/** A paid breakdown with its titles, subtitles, bold text and source links. */
export default function BreakdownText({ text }: { text: string }) {
  return (
    <div className="space-y-2 break-words leading-relaxed">
      {parseBreakdown(text).map((block, i) => {
        switch (block.kind) {
          case "title":
            return <h2 key={i} className="text-base font-bold leading-snug"><InlineText content={block.content} /></h2>;
          case "section":
            return (
              <h3 key={i} className="!mt-4 border-t border-[#dddddd] pt-3 text-[15px] font-bold text-[#166534]">
                <InlineText content={block.content} />
              </h3>
            );
          case "subtitle":
            return <h4 key={i} className="!mt-3 text-sm font-bold"><InlineText content={block.content} /></h4>;
          case "table":
            return (
              <table key={i} className="w-full border-collapse text-[13px] leading-snug">
                <thead>
                  <tr>
                    {block.rows[0].map((cell, k) => <th key={k} scope="col" className="border-b border-[#bbbbbb] py-1.5 pr-2 text-left align-bottom font-bold"><InlineText content={cell} /></th>)}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.slice(1).map((row, j) => (
                    <tr key={j}>
                      {row.map((cell, k) => <td key={k} className={`border-b border-[#eeeeee] py-1.5 pr-2 align-top ${k === 0 ? "text-[#444]" : "tabular-nums"}`}><InlineText content={cell} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          case "bullets":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-4">
                {block.lines.map((line, j) => <li key={j}><InlineText content={line} /></li>)}
              </ul>
            );
          default:
            return (
              <p key={i}>
                {block.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    <InlineText content={line} />
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
