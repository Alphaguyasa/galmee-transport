"use client";

import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Saves a ready-made CSV text as a file (made in the browser, so it also works offline). */
export function CsvDownloadButton({ csv, fileName, label }: { csv: string; fileName: string; label: string }) {
  function save() {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button
      type="button"
      onClick={save}
      className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-start bg-card py-3 text-left whitespace-normal")}
    >
      <Download aria-hidden />
      {label}
    </button>
  );
}
