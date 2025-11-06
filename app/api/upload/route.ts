import { NextRequest, NextResponse } from "next/server";
// We import pdf-parse via Node's createRequire to access its CJS build safely with Turbopack
import { createRequire } from "module";
const require = createRequire(import.meta.url);
let PDFParseCls: any = null;

export const runtime = "nodejs"; // ensure Node APIs for Buffer

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: "Missing 'file'" }, { status: 400 });
    }
    const name = (file as any).name || "upload";
    const type = file.type || "application/octet-stream";
    const buf = Buffer.from(await file.arrayBuffer());

    if (type === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
      try {
        if (!PDFParseCls) {
          const mod = require("pdf-parse");
          PDFParseCls = mod.PDFParse || mod.default?.PDFParse || mod; // support various shapes
        }
        const parser = new PDFParseCls({ data: new Uint8Array(buf) });
        const textRes = await parser.getText();
        await parser.destroy?.();
        const text = textRes?.text || "";
        return NextResponse.json({ filename: name, type: "pdf", text });
      } catch (e: any) {
        return NextResponse.json({ error: e?.message || "Failed to parse PDF" }, { status: 500 });
      }
    }

    // Fallback: treat as utf-8 text
    const text = buf.toString("utf8");
    return NextResponse.json({ filename: name, type: "text", text });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Upload failed" }, { status: 500 });
  }
}
