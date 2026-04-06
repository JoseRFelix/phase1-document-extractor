"use client"

import { useMemo, useState } from "react"
import {
  CheckCircle2Icon,
  FileImageIcon,
  FileTextIcon,
  InfoIcon,
  ReceiptTextIcon,
  TriangleAlertIcon,
  UploadIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import {
  ACCEPTED_FILE_INPUT,
  MAX_PDF_PAGES,
  MAX_UPLOAD_SIZE_BYTES,
  type ExtractInvoiceResponse,
  type ExtractInvoiceSuccessResponse,
} from "@/lib/invoice-schema"

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatValue(value: string | number | null) {
  if (value == null) {
    return "Not found"
  }

  if (typeof value === "number") {
    return value.toLocaleString(undefined, {
      maximumFractionDigits: 2,
      minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    })
  }

  return value
}

function formatCurrencyAmount(value: number | null, currency: string | null) {
  if (value == null) {
    return "Not found"
  }

  if (currency && /^[A-Za-z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currency.toUpperCase(),
      }).format(value)
    } catch {
      return `${currency.toUpperCase()} ${value.toFixed(2)}`
    }
  }

  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function getStrategyLabel(strategy: ExtractInvoiceSuccessResponse["metadata"]["strategy"]) {
  switch (strategy) {
    case "image-upload":
      return "Image input"
    case "pdf-images":
      return "PDF pages"
    case "pdf-hybrid":
      return "PDF hybrid"
    case "pdf-file-fallback":
      return "PDF fallback"
    default:
      return strategy
  }
}

export function InvoiceExtractor() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [response, setResponse] = useState<ExtractInvoiceSuccessResponse | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const rawJson = useMemo(() => {
    if (!response) {
      return ""
    }

    return JSON.stringify(response.extraction, null, 2)
  }, [response])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!selectedFile) {
      setError("Choose a PDF, PNG, or JPG file first.")
      return
    }

    setPending(true)
    setError(null)
    setResponse(null)

    try {
      const formData = new FormData()
      formData.append("file", selectedFile)

      const res = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      })

      const data = (await res.json()) as ExtractInvoiceResponse

      if (!res.ok || !data.success) {
        setError(data.success ? "Extraction failed." : data.error)
        return
      }

      setResponse(data)
    } catch {
      setError("The request failed before Gemini returned a result.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <Card className="border border-border/70">
          <CardHeader>
            <CardTitle>Upload an invoice</CardTitle>
            <CardDescription>
              This v1 handles one document at a time and extracts a strict invoice
              JSON payload with Gemini.
            </CardDescription>
            <CardAction>
              <Badge variant="secondary">Gemini</Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
              <FieldGroup>
                <Field data-invalid={!!error}>
                  <FieldLabel htmlFor="invoice-file">Document file</FieldLabel>
                  <Input
                    id="invoice-file"
                    type="file"
                    accept={ACCEPTED_FILE_INPUT}
                    aria-invalid={!!error}
                    disabled={pending}
                    onChange={(event) => {
                      setError(null)
                      setResponse(null)
                      setSelectedFile(event.target.files?.[0] ?? null)
                    }}
                  />
                  <FieldDescription>
                    Supported: PDF, PNG, JPG, JPEG. Keep files under{" "}
                    {formatBytes(MAX_UPLOAD_SIZE_BYTES)}.
                  </FieldDescription>
                  {error && <FieldError>{error}</FieldError>}
                </Field>
              </FieldGroup>

              {selectedFile && (
                <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {selectedFile.type === "application/pdf" ? (
                      <FileTextIcon />
                    ) : (
                      <FileImageIcon />
                    )}
                    <span className="truncate">{selectedFile.name}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{formatBytes(selectedFile.size)}</Badge>
                    <Badge variant="outline">
                      {selectedFile.type || "Unknown type"}
                    </Badge>
                  </div>
                </div>
              )}

              <Button disabled={pending || !selectedFile} type="submit">
                {pending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <UploadIcon data-icon="inline-start" />
                )}
                {pending ? "Extracting invoice" : "Extract invoice"}
              </Button>
            </form>
          </CardContent>
          <CardFooter className="justify-between gap-3 text-xs text-muted-foreground">
            <span>Page-image heavy PDF path</span>
            <span>Up to {MAX_PDF_PAGES} PDF pages per request</span>
          </CardFooter>
        </Card>

        <Alert>
          <InfoIcon />
          <AlertTitle>V1 scope</AlertTitle>
          <AlertDescription>
            This version is intentionally invoice-only, favors rendered PDF pages,
            and keeps the response schema tight. Storage and contract extraction can
            come next.
          </AlertDescription>
        </Alert>
      </div>

      <Card className="border border-border/70">
        <CardHeader>
          <CardTitle>Extraction result</CardTitle>
          <CardDescription>
            Review the structured output, missing critical fields, and the raw JSON
            that came back from Gemini.
          </CardDescription>
          {response && (
            <CardAction>
              <Badge
                variant={response.review.needsHumanReview ? "outline" : "secondary"}
              >
                {response.review.needsHumanReview ? "Needs review" : "Ready"}
              </Badge>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {!response && !error && (
            <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 p-6 text-sm text-muted-foreground">
              Upload a document to see invoice fields, line items, and the raw JSON
              output here.
            </div>
          )}

          {response && (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">
                  {response.extraction.isInvoice ? "Invoice" : "Not an invoice"}
                </Badge>
                <Badge variant="outline">
                  {getStrategyLabel(response.metadata.strategy)}
                </Badge>
                <Badge variant="outline">{response.metadata.model}</Badge>
                {response.metadata.processedPages && (
                  <Badge variant="outline">
                    {response.metadata.processedPages}
                    {response.metadata.truncatedPages &&
                    response.metadata.pageCount !== null
                      ? ` / ${response.metadata.pageCount}`
                      : ""}{" "}
                    pages
                  </Badge>
                )}
              </div>

              {!response.extraction.isInvoice && (
                <Alert variant="destructive">
                  <TriangleAlertIcon />
                  <AlertTitle>Document classification warning</AlertTitle>
                  <AlertDescription>
                    Gemini did not classify the upload as an invoice. Treat the
                    extracted fields as low-confidence.
                  </AlertDescription>
                </Alert>
              )}

              {response.review.needsHumanReview && (
                <Alert>
                  <TriangleAlertIcon />
                  <AlertTitle>Human review recommended</AlertTitle>
                  <AlertDescription>
                    {response.review.missingCriticalFields.length > 0
                      ? `Missing critical fields: ${response.review.missingCriticalFields.join(", ")}.`
                      : "The output should be reviewed before you trust it downstream."}
                  </AlertDescription>
                </Alert>
              )}

              {response.metadata.warnings.length > 0 && (
                <Alert>
                  <InfoIcon />
                  <AlertTitle>Processing notes</AlertTitle>
                  <AlertDescription>
                    <div className="flex flex-col gap-1">
                      {response.metadata.warnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Vendor
                  </div>
                  <div className="mt-1 text-sm">
                    {formatValue(response.extraction.vendorName)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Invoice number
                  </div>
                  <div className="mt-1 text-sm">
                    {formatValue(response.extraction.invoiceNumber)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Invoice date
                  </div>
                  <div className="mt-1 text-sm">
                    {formatValue(response.extraction.invoiceDate)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Due date
                  </div>
                  <div className="mt-1 text-sm">
                    {formatValue(response.extraction.dueDate)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Customer
                  </div>
                  <div className="mt-1 text-sm">
                    {formatValue(response.extraction.customerName)}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/60 p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Total
                  </div>
                  <div className="mt-1 text-sm">
                    {formatCurrencyAmount(
                      response.extraction.total,
                      response.extraction.currency,
                    )}
                  </div>
                </div>
              </div>

              <FieldSeparator />

              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ReceiptTextIcon />
                  <span>Line items</span>
                  <Badge variant="outline">
                    {response.extraction.lineItems.length}
                  </Badge>
                </div>

                {response.extraction.lineItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground">
                    No reliable line items were extracted from this upload.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {response.extraction.lineItems.map((lineItem, index) => (
                      <div
                        key={`${lineItem.description}-${index}`}
                        className="rounded-lg border border-border/70 bg-background/60 p-3"
                      >
                        <div className="text-sm font-medium">
                          {lineItem.description || `Line item ${index + 1}`}
                        </div>
                        <div className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                          <div>
                            Quantity: {formatValue(lineItem.quantity)}
                          </div>
                          <div>
                            Unit price:{" "}
                            {formatCurrencyAmount(
                              lineItem.unitPrice,
                              response.extraction.currency,
                            )}
                          </div>
                          <div>
                            Amount:{" "}
                            {formatCurrencyAmount(
                              lineItem.amount,
                              response.extraction.currency,
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {response.extraction.notes && (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <div className="text-sm font-medium">Notes</div>
                    <div className="rounded-lg border border-border/70 bg-background/60 p-3 text-sm">
                      {response.extraction.notes}
                    </div>
                  </div>
                </>
              )}

              <Separator />

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <CheckCircle2Icon />
                    <span>Raw JSON</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {response.metadata.durationMs} ms
                  </div>
                </div>
                <ScrollArea className="h-80 rounded-lg border border-border/70 bg-background/60">
                  <pre className="p-4 text-xs leading-5 text-foreground">
                    {rawJson}
                  </pre>
                </ScrollArea>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
