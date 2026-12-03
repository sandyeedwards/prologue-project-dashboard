"use client";

import { useState } from "react";

function responseFilename(response: Response, fallback: string): string {
  const disposition = response.headers.get("content-disposition") ?? "";
  return disposition.match(/filename="([^"]+)"/i)?.[1] ?? fallback;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * Downloads the ADP CSV and the PDF summary. The button names exactly what it exports (type,
 * period, scope) and the result is announced: which files were saved, or that it failed.
 */
export function PayrollExportButton({
  csvUrl,
  pdfUrl,
  label,
  periodLabel,
}: {
  csvUrl: string;
  pdfUrl: string;
  /** e.g. "Export PTO · Jul 16–31 · all employees" */
  label: string;
  periodLabel: string;
}) {
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "working" } | { kind: "done"; files: string[] } | { kind: "error" }
  >({ kind: "idle" });

  const exportFiles = async () => {
    setState({ kind: "working" });
    try {
      const [csvResponse, pdfResponse] = await Promise.all([
        fetch(csvUrl, { credentials: "same-origin" }),
        fetch(pdfUrl, { credentials: "same-origin" }),
      ]);
      if (!csvResponse.ok || !pdfResponse.ok) throw new Error("Export failed");
      const [csvBlob, pdfBlob] = await Promise.all([csvResponse.blob(), pdfResponse.blob()]);
      const csvName = responseFilename(csvResponse, "Prologue_Time_ADP.csv");
      const pdfName = responseFilename(pdfResponse, "Prologue_Time_Summary.pdf");
      saveBlob(csvBlob, csvName);
      window.setTimeout(() => saveBlob(pdfBlob, pdfName), 180);
      setState({ kind: "done", files: [csvName, pdfName] });
    } catch {
      setState({ kind: "error" });
    }
  };

  return (
    <div className="payroll-export-action">
      <button
        className="button button--primary"
        type="button"
        onClick={exportFiles}
        disabled={state.kind === "working"}
      >
        {state.kind === "working"
          ? "Preparing files…"
          : state.kind === "error"
            ? "Try export again"
            : label}
      </button>
      <p
        className={`payroll-export-action__result payroll-export-action__result--${state.kind}`}
        role={state.kind === "error" ? "alert" : "status"}
        aria-live="polite"
      >
        {state.kind === "done"
          ? `✓ Downloaded ${state.files.join(" and ")} for ${periodLabel}.`
          : state.kind === "error"
            ? "▲ The export could not be prepared, so nothing was downloaded. Try again; if it fails again, the server may be unavailable."
            : "Downloads 2 files: the ADP CSV and a PDF summary."}
      </p>
    </div>
  );
}
