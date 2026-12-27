import { Fragment } from "react";
import { parseRichLine, storyBoldWeight, toRichRuns } from "@kitabee/core";

// Story text with its **bold**, *italic* and __underline__ marks applied.
// Newlines are kept as text: render inside whitespace-pre-wrap.
export function RichText({ text, fontFamily }: { text: string; fontFamily: string }) {
  return text.split("\n").map((line, i) => (
    <Fragment key={i}>
      {i > 0 && "\n"}
      {toRichRuns(parseRichLine(line)).map((run, j) =>
        run.bold || run.italic || run.underline ? (
          <span
            key={j}
            style={{
              fontWeight: run.bold ? storyBoldWeight(fontFamily) : undefined,
              fontStyle: run.italic ? "italic" : undefined,
              textDecoration: run.underline ? "underline" : undefined,
            }}
          >
            {run.text}
          </span>
        ) : <Fragment key={j}>{run.text}</Fragment>
      )}
    </Fragment>
  ));
}
