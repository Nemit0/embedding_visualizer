import { NextRequest, NextResponse } from "next/server";
import { XMLParser } from "fast-xml-parser";

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") || "all:retrieval-augmented";
    const start = parseInt(url.searchParams.get("start") || "0", 10);
    const max = Math.min(50, Math.max(1, parseInt(url.searchParams.get("max") || "20", 10)));
    const sort = url.searchParams.get("sort") || "relevance"; // relevance | submittedDate

    const apiUrl = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(q)}&start=${start}&max_results=${max}&sortBy=${encodeURIComponent(sort)}`;
    const res = await fetch(apiUrl, { headers: { "User-Agent": "RAGVisualizer/1.0 (https://example.com)" } });
    const xml = await res.text();

    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
    const feed = parser.parse(xml);

    const entriesRaw = Array.isArray(feed?.feed?.entry) ? feed.feed.entry : (feed?.feed?.entry ? [feed.feed.entry] : []);
    const entries = entriesRaw.map((e: any) => {
      const id: string = e.id || "";
      const arxivId = id.split("/").pop() || id;
      const title: string = (e.title || "").trim();
      const summary: string = (e.summary || "").trim();
      const authors = (Array.isArray(e.author) ? e.author : e.author ? [e.author] : []).map((a: any) => a.name).filter(Boolean);
      const links = Array.isArray(e.link) ? e.link : e.link ? [e.link] : [];
      const pdfUrl = links.find((l: any) => l["@_type"] === "application/pdf")?.["@_href"] || `https://arxiv.org/pdf/${arxivId}.pdf`;
      const updated = e.updated || "";
      const published = e.published || "";
      return { id, arxivId, title, summary, authors, pdfUrl, updated, published };
    });

    return NextResponse.json({ entries, count: entries.length, query: q });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "arXiv fetch failed" }, { status: 500 });
  }
}

