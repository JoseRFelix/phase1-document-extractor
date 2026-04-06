import { extractInvoiceFromUpload } from "@/lib/invoice-extraction"
import type { ExtractInvoiceErrorResponse } from "@/lib/invoice-schema"

export const runtime = "nodejs"

function errorResponse(message: string, status: number) {
  const body: ExtractInvoiceErrorResponse = {
    success: false,
    error: message,
  }

  return Response.json(body, { status })
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const file = formData.get("file")

    if (!(file instanceof File)) {
      return errorResponse("Upload a single file under the `file` field.", 400)
    }

    const response = await extractInvoiceFromUpload(file)

    return Response.json(response)
  } catch (error) {
    console.error("Invoice extraction failed", error)

    if (error instanceof Error) {
      if (
        error.message.includes("supported") ||
        error.message.includes("smaller") ||
        error.message.includes("Upload")
      ) {
        return errorResponse(error.message, 400)
      }

      if (error.message.includes("GOOGLE_GENERATIVE_AI_API_KEY")) {
        return errorResponse(error.message, 500)
      }

      return errorResponse(error.message, 500)
    }

    return errorResponse("Unexpected extraction error.", 500)
  }
}
