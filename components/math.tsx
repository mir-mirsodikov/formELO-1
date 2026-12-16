import katex from "katex";
import "katex/dist/katex.min.css";

/** Server-rendered LaTeX. `block` puts the formula on its own line. */
export function Math({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = katex.renderToString(tex, { displayMode: block, throwOnError: true });
  return block ? (
    <div className="my-4 overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}
