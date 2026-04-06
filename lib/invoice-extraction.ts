import "server-only"

import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google"
import { generateText, Output } from "ai"

import {
  DEFAULT_GEMINI_MODEL,
  MAX_PDF_PAGES,
  MAX_UPLOAD_SIZE_BYTES,
  SUPPORTED_FILE_MIME_TYPES,
  type ExtractInvoiceSuccessResponse,
  type ExtractionReview,
  type ExtractionStrategy,
  type InvoiceExtraction,
  type SupportedFileMimeType,
  invoiceExtractionSchema,
} from "@/lib/invoice-schema"
import { extractPdfArtifacts } from "@/lib/pdf-utils"

type PromptPart =
  | {
      type: "text"
      text: string
    }
  | {
      type: "file"
      data: Uint8Array
      mediaType: string
    }

const NULLABLE_STRING_FIELDS: Array<keyof Pick<
  InvoiceExtraction,
  | "invoiceNumber"
  | "invoiceDate"
  | "dueDate"
  | "vendorName"
  | "vendorAddress"
  | "customerName"
  | "customerAddress"
  | "currency"
  | "paymentTerms"
  | "notes"
>> = [
  "invoiceNumber",
  "invoiceDate",
  "dueDate",
  "vendorName",
  "vendorAddress",
  "customerName",
  "customerAddress",
  "currency",
  "paymentTerms",
  "notes",
]

const CRITICAL_FIELDS: Array<[keyof InvoiceExtraction, string]> = [
  ["vendorName", "Vendor name"],
  ["invoiceNumber", "Invoice number"],
  ["invoiceDate", "Invoice date"],
  ["total", "Invoice total"],
]

function resolveMimeType(file: File): SupportedFileMimeType | null {
  if (SUPPORTED_FILE_MIME_TYPES.includes(file.type as SupportedFileMimeType)) {
    return file.type as SupportedFileMimeType
  }

  const lowerName = file.name.toLowerCase()

  if (lowerName.endsWith(".pdf")) {
    return "application/pdf"
  }

  if (lowerName.endsWith(".png")) {
    return "image/png"
  }

  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg"
  }

  return null
}

function buildInstructions({
  strategy,
  pageCount,
  processedPages,
  truncatedPages,
  includeSupplementalText,
}: {
  strategy: ExtractionStrategy
  pageCount: number | null
  processedPages: number | null
  truncatedPages: boolean
  includeSupplementalText: boolean
}) {
  const lines = [
    "You extract invoice data into a strict JSON object.",
    "Determine whether the document is an invoice.",
    "If the document is not an invoice, set isInvoice to false, return null for scalar fields, and return an empty lineItems array.",
    "If a field is missing or uncertain, return null instead of guessing.",
    "Do not invent values or normalize them beyond what is clearly present in the document.",
    "Preserve invoice IDs, dates, party names, addresses, and notes as written when possible.",
    "Return numeric values as numbers without currency symbols or thousands separators.",
    "Return an empty lineItems array if no reliable line items are visible.",
  ]

  if (strategy === "pdf-hybrid") {
    lines.push(
      "Use the rendered page images as the primary source of truth. The extracted PDF text is supplemental context only.",
    )
  }

  if (strategy === "pdf-images") {
    lines.push("Use the rendered PDF page images as the source of truth.")
  }

  if (strategy === "pdf-file-fallback") {
    lines.push(
      "The PDF pages could not be rendered locally, so analyze the attached PDF file directly.",
    )
  }

  if (strategy === "image-upload") {
    lines.push("Analyze the attached image directly.")
  }

  if (pageCount && processedPages) {
    lines.push(
      truncatedPages
        ? `Only the first ${processedPages} of ${pageCount} PDF pages are attached. Extract data only from the attached pages.`
        : `All ${processedPages} PDF pages are attached in order.`,
    )
  }

  if (includeSupplementalText) {
    lines.push(
      "A page-by-page text extract is included after the images to help with low-contrast or dense layouts.",
    )
  }

  return lines.join("\n")
}

function hasUsefulText(pageTexts: string[]) {
  const combined = pageTexts.join(" ").replace(/\s+/g, " ").trim()

  return combined.length >= 180
}

function buildSupplementalText(pageTexts: string[]) {
  const text = pageTexts
    .map((pageText, index) =>
      pageText
        ? `Page ${index + 1}\n${pageText}`
        : `Page ${index + 1}\n[No useful embedded text found]`,
    )
    .join("\n\n")

  return text.length > 12000 ? `${text.slice(0, 12000)}\n\n[Truncated]` : text
}

function buildPdfImageParts({
  instructions,
  pageImages,
  supplementalText,
}: {
  instructions: string
  pageImages: Array<{ pageNumber: number; png: Uint8Array }>
  supplementalText: string | null
}) {
  const parts: PromptPart[] = [{ type: "text", text: instructions }]

  for (const pageImage of pageImages) {
    parts.push({
      type: "text",
      text: `Rendered PDF page ${pageImage.pageNumber}.`,
    })
    parts.push({
      type: "file",
      data: pageImage.png,
      mediaType: "image/png",
    })
  }

  if (supplementalText) {
    parts.push({
      type: "text",
      text: `Supplemental extracted text from the same PDF pages:\n\n${supplementalText}`,
    })
  }

  return parts
}

function normalizeNullableString(value: string | null) {
  if (value == null) {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeExtraction(extraction: InvoiceExtraction): InvoiceExtraction {
  const normalized = { ...extraction } as InvoiceExtraction

  for (const field of NULLABLE_STRING_FIELDS) {
    normalized[field] = normalizeNullableString(
      normalized[field] as string | null,
    ) as never
  }

  normalized.lineItems = normalized.lineItems
    .map((lineItem) => ({
      ...lineItem,
      description: lineItem.description.trim(),
    }))
    .filter(
      (lineItem) =>
        lineItem.description.length > 0 ||
        lineItem.quantity !== null ||
        lineItem.unitPrice !== null ||
        lineItem.amount !== null,
    )

  return normalized
}

function buildReview(extraction: InvoiceExtraction): ExtractionReview {
  const missingCriticalFields = CRITICAL_FIELDS.flatMap(([field, label]) => {
    const value = extraction[field]
    const isMissing =
      value == null || (typeof value === "string" && value.trim().length === 0)

    return isMissing ? [label] : []
  })

  return {
    needsHumanReview:
      !extraction.isInvoice ||
      missingCriticalFields.length > 0 ||
      extraction.total === null,
    missingCriticalFields,
  }
}

export async function extractInvoiceFromUpload(
  file: File,
): Promise<ExtractInvoiceSuccessResponse> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new Error(
      "Set GOOGLE_GENERATIVE_AI_API_KEY before using the invoice extractor.",
    )
  }

  const mimeType = resolveMimeType(file)

  if (!mimeType) {
    throw new Error("Only PDF, PNG, JPG, and JPEG files are supported in v1.")
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error("Files must be 15 MB or smaller in v1.")
  }

  const fileBytes = new Uint8Array(await file.arrayBuffer())
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL

  let strategy: ExtractionStrategy = "image-upload"
  let pageCount: number | null = null
  let processedPages: number | null = null
  let truncatedPages = false
  let textDetected = false
  let warnings: string[] = []
  let parts: PromptPart[]

  if (mimeType === "application/pdf") {
    const artifacts = await extractPdfArtifacts(fileBytes, MAX_PDF_PAGES)

    pageCount = artifacts.pageCount
    processedPages = artifacts.processedPages
    truncatedPages = artifacts.truncatedPages
    warnings = artifacts.warnings
    textDetected = artifacts.pageTexts.some((pageText) => pageText.length > 0)

    const supplementalText = hasUsefulText(artifacts.pageTexts)
      ? buildSupplementalText(artifacts.pageTexts)
      : null

    if (artifacts.pageImages.length > 0) {
      strategy = supplementalText ? "pdf-hybrid" : "pdf-images"
      parts = buildPdfImageParts({
        instructions: buildInstructions({
          strategy,
          pageCount,
          processedPages,
          truncatedPages,
          includeSupplementalText: supplementalText !== null,
        }),
        pageImages: artifacts.pageImages,
        supplementalText,
      })
    } else {
      strategy = "pdf-file-fallback"
      warnings = [
        ...warnings,
        "PDF page rendering was unavailable, so Gemini analyzed the PDF file directly.",
      ]
      parts = [
        {
          type: "text",
          text: buildInstructions({
            strategy,
            pageCount,
            processedPages,
            truncatedPages,
            includeSupplementalText: supplementalText !== null,
          }),
        },
        {
          type: "file",
          data: fileBytes,
          mediaType: "application/pdf",
        },
      ]

      if (supplementalText) {
        parts.push({
          type: "text",
          text: `Supplemental extracted text from the same PDF pages:\n\n${supplementalText}`,
        })
      }
    }
  } else {
    parts = [
      {
        type: "text",
        text: buildInstructions({
          strategy,
          pageCount,
          processedPages,
          truncatedPages,
          includeSupplementalText: false,
        }),
      },
      {
        type: "file",
        data: fileBytes,
        mediaType: mimeType,
      },
    ]
  }

  const startedAt = Date.now()
  const result = await generateText({
    model: google(model),
    temperature: 0,
    providerOptions: {
      google: {
        thinkingConfig: {
          thinkingLevel: "minimal",
        },
      } satisfies GoogleLanguageModelOptions,
    },
    output: Output.object({
      schema: invoiceExtractionSchema,
    }),
    messages: [
      {
        role: "user",
        content: parts,
      },
    ],
  })

  const extraction = normalizeExtraction(result.output)

  return {
    success: true,
    extraction,
    metadata: {
      fileName: file.name,
      fileSize: file.size,
      mimeType,
      model,
      strategy,
      pageCount,
      processedPages,
      truncatedPages,
      textDetected,
      warnings,
      durationMs: Date.now() - startedAt,
    },
    review: buildReview(extraction),
  }
}
