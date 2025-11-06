"use client";
import React from "react";

type Props = {
  onText: (text: string, filename?: string) => void;
};

export default function UploadBox({ onText }: Props) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const resp = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || `Failed to parse ${file.name}`);
        onText(data.text || "", data.filename);
      }
    } catch (e: any) {
      setError(e?.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <label className="inline-flex items-center gap-2 px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm cursor-pointer">
        <input
          type="file"
          className="hidden"
          accept=".txt,.md,.pdf"
          multiple
          onChange={(e) => handleFiles(e.target.files)}
        />
        <span>Upload .txt / .md / .pdf</span>
      </label>
      {busy && <span className="text-sm text-neutral-500">Parsing…</span>}
      {error && <span className="text-sm text-red-600">{error}</span>}
    </div>
  );
}

