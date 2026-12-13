"use client";

import { zipSync } from "fflate";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { GeneratedFile } from "@/lib/api";
import { resultImageUrl, slugify } from "@/lib/gallery";

type DownloadGalleryButtonProps = {
  files: GeneratedFile[];
  /** File name of the archive, without the extension. */
  archiveName: string;
};

const PARALLEL_DOWNLOADS = 4;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Downloads the generated photos of one catalog as a single ZIP archive. */
export function DownloadGalleryButton({ files, archiveName }: DownloadGalleryButtonProps) {
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = done !== null;

  async function handleDownload() {
    setError(null);
    setDone(0);

    try {
      const photos: Array<{ name: string; data: Uint8Array } | undefined> = new Array(files.length);
      const digits = String(files.length).length;
      let next = 0;
      let finished = 0;

      async function worker() {
        while (next < files.length) {
          const index = next++;
          const file = files[index];
          const response = await fetch(resultImageUrl(file));
          if (!response.ok) {
            throw new Error(`Photo ${index + 1}: HTTP ${response.status}`);
          }
          const type = response.headers.get("Content-Type")?.split(";")[0].trim() ?? "";
          const extension = EXTENSION_BY_TYPE[type] ?? file.file_ext ?? "png";
          const position = String(index + 1).padStart(digits, "0");
          photos[index] = {
            name: `${slugify(file.project_name) || "zdjecie"}-${position}.${extension}`,
            data: new Uint8Array(await response.arrayBuffer()),
          };
          finished += 1;
          setDone(finished);
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(PARALLEL_DOWNLOADS, files.length) }, () => worker()),
      );

      // Images are already compressed, so they are stored as they are (level 0).
      const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
      for (const photo of photos) {
        if (photo) entries[photo.name] = [photo.data, { level: 0 }];
      }
      const archive = zipSync(entries);

      const url = URL.createObjectURL(new Blob([archive as BlobPart], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${archiveName}.zip`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError("Nie udało się pobrać galerii. Spróbuj ponownie.");
    } finally {
      setDone(null);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button type="button" disabled={busy || files.length === 0} onClick={handleDownload}>
        {busy ? `Pobieram ${done} z ${files.length}…` : "Pobierz galerię"}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
