import { PDFDocument, type PDFPage } from "pdf-lib";

export async function createReadingPdf(printPdf: ArrayBuffer) {
  const source = await PDFDocument.load(printPdf);
  const pages = source.getPages();
  if (!pages.length) throw new Error("The book PDF has no pages");

  const book = await PDFDocument.create();
  book.setCreator("Flipping Smiles");
  const firstPage = pages[0].getSize();
  // The wraparound cover already spans both panels. Older files can start
  // directly with interior pages when no cover was available.
  const hasWraparoundCover = firstPage.width > firstPage.height * 1.5;
  if (hasWraparoundCover) {
    const [cover] = await book.copyPages(source, [0]);
    book.addPage(cover);
  }

  async function drawLeaf(spread: PDFPage, leaf: PDFPage, x: number) {
    // Print padding pages have no content stream. Leave their space white.
    if (!leaf.node.Contents()) return;
    const embedded = await book.embedPage(leaf);
    spread.drawPage(embedded, { x, y: (spread.getHeight() - embedded.height) / 2 });
  }

  for (let index = hasWraparoundCover ? 1 : 0; index < pages.length; index += 2) {
    const left = pages[index];
    const right = pages[index + 1];
    const leftSize = left.getSize();
    const rightSize = right?.getSize() ?? leftSize;
    const spread = book.addPage([leftSize.width + rightSize.width, Math.max(leftSize.height, rightSize.height)]);
    await drawLeaf(spread, left, 0);
    if (right) await drawLeaf(spread, right, leftSize.width);
  }

  return book.save();
}
