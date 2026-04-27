import { NextResponse } from "next/server";

/**
 * Returns a NextResponse for an OpenAI API error, surfacing API key / auth
 * issues with a clear message instead of a generic failure string.
 */
export function openAIErrorResponse(err: any, fallback: string): NextResponse {
  if (err?.status === 401 || err?.constructor?.name === "AuthenticationError") {
    return NextResponse.json(
      {
        error: `OpenAI API key error: ${err?.message ?? "Invalid or missing API key. Please check your OPENAI_API_KEY."}`,
      },
      { status: 401 }
    );
  }
  return NextResponse.json(
    { error: err?.message || fallback },
    { status: 500 }
  );
}

/**
 * Same check, but returns a plain Response (used by streaming routes).
 */
export function openAIErrorPlainResponse(err: any, fallback: string): Response {
  if (err?.status === 401 || err?.constructor?.name === "AuthenticationError") {
    return new Response(
      `OpenAI API key error: ${err?.message ?? "Invalid or missing API key. Please check your OPENAI_API_KEY."}`,
      { status: 401 }
    );
  }
  return new Response(err?.message || fallback, { status: 500 });
}
