import "server-only"

import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { createCanvas } from "@napi-rs/canvas"
import {
  GlobalWorkerOptions,
  getDocument,
} from "pdfjs-dist/legacy/build/pdf.mjs"

// In Next.js server bundles, PDF.js's default "./pdf.worker.mjs" points at a
// generated .next chunk instead of the actual package file. Force the fake
// worker loader to import the real worker module from node_modules.
GlobalWorkerOptions.workerSrc = pathToFileURL(
  join(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
).toString()

type RenderedPdfPage = {
  pageNumber: number
  png: Uint8Array
}

export type PdfArtifacts = {
  pageCount: number
  processedPages: number
  truncatedPages: boolean
  pageTexts: string[]
  pageImages: RenderedPdfPage[]
  warnings: string[]
}

function normalizePdfText(text: string) {
  return text.replace(/\s+/g, " ").trim()
}

function getRenderScale(width: number) {
  if (width <= 0) {
    return 1.5
  }

  return Math.min(2, Math.max(1.3, 1600 / width))
}

export async function extractPdfArtifacts(
  pdfBytes: Uint8Array,
  maxPages: number,
): Promise<PdfArtifacts> {
  const document = await getDocument({
    data: pdfBytes,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise

  const pageCount = document.numPages
  const processedPages = Math.min(pageCount, maxPages)
  const pageTexts: string[] = []
  const pageImages: RenderedPdfPage[] = []
  const warnings: string[] = []

  try {
    for (let pageNumber = 1; pageNumber <= processedPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber)

      try {
        const textContent = await page.getTextContent()
        const pageText = normalizePdfText(
          textContent.items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" "),
        )

        pageTexts.push(pageText)
      } catch {
        pageTexts.push("")
        warnings.push(`Text extraction failed on page ${pageNumber}.`)
      }

      try {
        const baseViewport = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({
          scale: getRenderScale(baseViewport.width),
        })

        const canvas = createCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        )
        const canvasContext = canvas.getContext("2d")

        await page.render({
          canvas: null,
          canvasContext: canvasContext as unknown as CanvasRenderingContext2D,
          viewport,
        }).promise

        pageImages.push({
          pageNumber,
          png: new Uint8Array(canvas.toBuffer("image/png")),
        })
      } catch {
        warnings.push(`Page ${pageNumber} could not be rendered as an image.`)
      } finally {
        page.cleanup()
      }
    }
  } finally {
    await document.destroy()
  }

  return {
    pageCount,
    processedPages,
    truncatedPages: pageCount > processedPages,
    pageTexts,
    pageImages,
    warnings,
  }
}
