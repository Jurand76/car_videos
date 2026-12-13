import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { DownloadGalleryButton } from "@/components/download-gallery-button";
import { GalleryPairGrid } from "@/components/gallery-pair-grid";
import { api } from "@/lib/api";
import { formatPlDateTime } from "@/lib/format-date";
import {
  buildSeriesCatalogs,
  fileDateStamp,
  photosLabel,
  seriesCatalogHref,
  slugify,
} from "@/lib/gallery";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Baza grafik — generacja",
};

type PageProps = {
  params: Promise<{ projectId: string; runId: string }>;
};

/** One generation run: pairs of the source photo and the photo generated from it. */
export default async function SeriesRunPage({ params }: PageProps) {
  const session = await auth();
  if (!session?.accessToken) {
    redirect("/login");
  }

  const { projectId, runId } = await params;
  const files = await api.listGeneratedFiles(session.accessToken, "series");
  const catalog = buildSeriesCatalogs(files).find((entry) => entry.projectId === projectId);
  const run = catalog?.runs.find((entry) => entry.id === runId);
  if (!catalog || !run) {
    notFound();
  }

  const createdAt = formatPlDateTime(run.startedAt);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm text-slate-500">Baza grafik · {catalog.title}</p>
          <h1 className="mt-1 text-2xl font-bold">{createdAt}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {photosLabel(run.items.length)}. Każda pozycja to zdjęcie wzorcowe i wygenerowane z niego
            zdjęcie. Kliknij pozycję, aby porównać je w powiększeniu. „Pobierz galerię” pobiera
            wszystkie wygenerowane zdjęcia w jednym pliku ZIP.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start gap-2 self-start sm:self-center">
          <Link
            href={seriesCatalogHref(catalog.projectId)}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Wróć do katalogu
          </Link>
          <DownloadGalleryButton
            files={run.items}
            archiveName={`${slugify(catalog.title) || "seria"}-${fileDateStamp(run.startedAt)}`}
          />
        </div>
      </header>

      <div className="mt-8">
        <GalleryPairGrid
          token={session.accessToken}
          files={run.items}
          emptyHref={seriesCatalogHref(catalog.projectId)}
          viewerTitle={catalog.title}
          viewerSubtitle={`generacja z ${createdAt}`}
        />
      </div>
    </div>
  );
}
