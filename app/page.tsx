import { InvoiceExtractor } from "@/components/invoice-extractor"

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex max-w-3xl flex-col gap-4">
        <span className="w-fit rounded-full border border-border/70 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
          Phase 1 document extractor
        </span>
        <div className="flex flex-col gap-3">
          <h1 className="max-w-4xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Gemini-powered invoice extraction for PDF and image uploads
          </h1>
          <p className="max-w-3xl text-base text-muted-foreground sm:text-lg">
            This v1 focuses on invoices only: upload a PDF or image, run a
            page-image-heavy extraction flow, and validate the result against a
            strict schema before you use it.
          </p>
        </div>
      </div>

      <InvoiceExtractor />
    </main>
  )
}
