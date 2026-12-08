// A PDF with one picture per page, written by hand (no dependency): each page is a JPEG drawn edge to edge.
// w, h: the page size in points (1/72 inch); jpeg: the picture's bytes (any pixel size, it is scaled to the page).
export type PdfPage = { jpeg: Uint8Array; px: number; py: number; w: number; h: number }; // px, py: the JPEG's pixel size

export function pdf(pages: PdfPage[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder(), chunks: Uint8Array[] = [], offsets: number[] = [];
  let size = 0;
  const put = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; chunks.push(u); size += u.length; };
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = size;
    put(`${n} 0 obj\n${body}\n`);
    if (stream) { put("stream\n"); put(stream); put("\nendstream\n"); }
    put("endobj\n");
  };
  put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // objects: 1 catalog, 2 page tree, then per page i: page 3+3i, picture 4+3i, drawing 5+3i
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] >>`);
  pages.forEach((p, i) => {
    const n = 3 + 3 * i, draw = enc.encode(`q ${p.w} 0 0 ${p.h} 0 0 cm /Im0 Do Q`);
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    obj(n + 1, `<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    obj(n + 2, `<< /Length ${draw.length} >>`, draw);
  });
  const count = 3 + 3 * pages.length, xref = size;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  chunks.reduce((at, c) => (out.set(c, at), at + c.length), 0);
  return out;
}
