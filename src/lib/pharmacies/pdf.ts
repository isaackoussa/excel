import type { TextItem } from './parse'

/** Sous-ensemble de l'API pdf.js utilisé ici (navigateur comme Node). */
export interface PdfDoc {
  numPages: number
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>
}

/** Récupère tous les morceaux de texte positionnés d'un document pdf.js. */
export async function extraireTexte(doc: PdfDoc): Promise<TextItem[]> {
  const out: TextItem[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const { items } = await page.getTextContent()
    for (const raw of items) {
      const it = raw as { str?: string; transform?: number[]; width?: number; height?: number }
      if (typeof it.str !== 'string' || !it.transform) continue
      out.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height, page: p })
    }
  }
  return out
}

/** Ouvre un PDF dans le navigateur (pdf.js chargé à la demande). */
export async function lirePdfNavigateur(data: ArrayBuffer): Promise<TextItem[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const tache = pdfjs.getDocument({ data: new Uint8Array(data) })
  try {
    return await extraireTexte(await tache.promise)
  } finally {
    await tache.destroy()
  }
}
