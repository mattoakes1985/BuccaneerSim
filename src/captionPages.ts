/** The longest page that still fits two lines of a phone caption, on the narrowest phones supported. */
export const PAGE_LETTERS = 58;

/** Splits a long call into short pages, preferring to break after a comma or full stop. No words are lost. */
export function captionPages(text: string, limit = PAGE_LETTERS): string[] {
  const pages: string[] = [];
  for (const row of text.split("\n")) {
    let rest = row.trim();
    while (rest.length > limit) {
      const head = rest.slice(0, limit + 1);
      const space = head.lastIndexOf(" "), pause = Math.max(...[". ", ", ", ": ", "; "].map(mark => head.lastIndexOf(mark)));
      // A pause very early in the page would leave a fragment on screen.
      const at = pause >= limit * 0.4 ? pause + 1 : space > 0 ? space : limit;
      pages.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pages.push(rest);
  }
  return pages;
}

/** The page to show `elapsed` seconds into a call of `seconds`, each page held in proportion to its length. */
export function pageAt(pages: readonly string[], elapsed: number, seconds: number): string {
  const total = pages.reduce((sum, page) => sum + page.length, 0);
  let left = Math.max(0, elapsed / seconds) * total;
  for (const page of pages) {
    if (left < page.length) return page;
    left -= page.length;
  }
  return pages.at(-1) ?? "";
}
