import Markdown from "react-markdown";
import gfm from "remark-gfm";

// Some saved responses put the header, divider and rows on a single line.
// Only restore boundaries for complete rows matching the divider's width.
function restoreTable(line: string) {
  const divider = /\|(?:\s*:?-+:?\s*\|){2,}/.exec(line);
  if (!divider || !divider.index) return line;
  const width = divider[0].split("|").length - 2;
  const row = new RegExp("^\\|(?:[^|]*\\|){" + width + "}");
  const before = line.slice(0, divider.index).trimEnd();
  const start = before.indexOf("|");
  if (start < 0 || row.exec(before.slice(start))?.[0] !== before.slice(start))
    return line;
  const rows = [before.slice(start), divider[0]];
  let rest = line.slice(divider.index + divider[0].length).trimStart();
  while (rest.startsWith("|")) {
    const match = row.exec(rest);
    if (!match) return line;
    rows.push(match[0]);
    rest = rest.slice(match[0].length).trimStart();
  }
  if (rows.length < 3) return line;
  return [before.slice(0, start).trimEnd(), rows.join("\n"), rest]
    .filter(Boolean)
    .join("\n\n");
}

export default function Report({ text }: { text: string }) {
  return (
    <div className="reportBody">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          table: ({ children }) => (
            <div
              className="reportScroll"
              role="region"
              aria-label="Report table"
              tabIndex={0}
            >
              <table>{children}</table>
            </div>
          ),
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {text.split(/\r?\n/).map(restoreTable).join("\n")}
      </Markdown>
    </div>
  );
}
