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

/** A paid breakdown with its titles, subtitles, bold text and source links. `large` is for the full-size chat. */
export default function BreakdownText({ text, large = false }: { text: string; large?: boolean }) {
  return (
    <div className={`break-words leading-relaxed ${large ? "space-y-3" : "space-y-2"}`}>
      {parseBreakdown(text).map((block, i) => {
        switch (block.kind) {
          case "title":
            return <h2 key={i} className={`font-bold leading-snug ${large ? "text-xl sm:text-2xl" : "text-base"}`}><InlineText content={block.content} /></h2>;
          case "section":
            return (
              <h3 key={i} className={`border-t border-[#dddddd] font-bold text-[#166534] ${large ? "!mt-6 pt-5 text-lg" : "!mt-4 pt-3 text-[15px]"}`}>
                <InlineText content={block.content} />
              </h3>
            );
          case "subtitle":
            return <h4 key={i} className={`!mt-3 font-bold ${large ? "text-base" : "text-sm"}`}><InlineText content={block.content} /></h4>;
          case "table":
            return (
              <table key={i} className={`w-full border-collapse leading-snug ${large ? "text-sm sm:text-[15px]" : "text-[13px]"}`}>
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
