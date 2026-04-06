import { z } from "zod"

export const DEFAULT_GEMINI_MODEL = "gemini-3-flash-preview"
export const MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024
export const MAX_PDF_PAGES = 5
export const ACCEPTED_FILE_INPUT = ".pdf,.png,.jpg,.jpeg"
export const SUPPORTED_FILE_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
] as const

export type SupportedFileMimeType = (typeof SUPPORTED_FILE_MIME_TYPES)[number]

export const invoiceLineItemSchema = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  unitPrice: z.number().nullable(),
  amount: z.number().nullable(),
})

export const invoiceExtractionSchema = z.object({
  isInvoice: z.boolean(),
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  vendorName: z.string().nullable(),
  vendorAddress: z.string().nullable(),
  customerName: z.string().nullable(),
  customerAddress: z.string().nullable(),
  currency: z.string().nullable(),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable(),
  paymentTerms: z.string().nullable(),
  notes: z.string().nullable(),
  lineItems: z.array(invoiceLineItemSchema),
})

export type InvoiceExtraction = z.infer<typeof invoiceExtractionSchema>

export type ExtractionStrategy =
  | "image-upload"
  | "pdf-images"
  | "pdf-hybrid"
  | "pdf-file-fallback"

export type ExtractionMetadata = {
  fileName: string
  fileSize: number
  mimeType: SupportedFileMimeType
  model: string
  strategy: ExtractionStrategy
  pageCount: number | null
  processedPages: number | null
  truncatedPages: boolean
  textDetected: boolean
  warnings: string[]
  durationMs: number
}

export type ExtractionReview = {
  needsHumanReview: boolean
  missingCriticalFields: string[]
}

export type ExtractInvoiceSuccessResponse = {
  success: true
  extraction: InvoiceExtraction
  metadata: ExtractionMetadata
  review: ExtractionReview
}

export type ExtractInvoiceErrorResponse = {
  success: false
  error: string
}

export type ExtractInvoiceResponse =
  | ExtractInvoiceSuccessResponse
  | ExtractInvoiceErrorResponse
