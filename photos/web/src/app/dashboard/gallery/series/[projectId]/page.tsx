import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { SeriesRunTiles } from "@/components/series-run-tiles";
import { api } from "@/lib/api";
import { formatPlDateTime } from "@/lib/format-date";
import { buildSeriesCatalogs, photosLabel, runsLabel, seriesRunHref } from "@/lib/gallery";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Baza grafik — zdjęcia seryjne",
};

type PageProps = {
  params: Promise<{ projectId: string }>;
};

/** A series catalog: one subfolder per press of "Przetwórz wszystkie zdjęcia". */
export default async function SeriesCatalogPage({ params }: PageProps) {
  const session = await auth();
  if (!session?.accessToken) {
    redirect("/login");
  }

  const { projectId } = await params;
  const files = await api.listGeneratedFiles(session.accessToken, "series");
  const catalog = buildSeriesCatalogs(files).find((entry) => entry.projectId === projectId);
  if (!catalog) {
    notFound();
  }

  const tiles = catalog.runs.map((run, index) => ({
    id: run.id,
    href: seriesRunHref(catalog.projectId, run.id),
    createdLabel: formatPlDateTime(run.startedAt),
    numberLabel: `Generacja nr ${catalog.runs.length - index}`,
    cover: run.cover,
    fileIds: run.items.map((item) => item.id),
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">Baza grafik · zdjęcia seryjne</p>
          <h1 className="mt-1 text-2xl font-bold">{catalog.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {runsLabel(catalog.runs.length)} · {photosLabel(catalog.photoCount)}. Każde przetworzenie
            zdjęć tworzy osobny podkatalog z datą i godziną. Wejdź do podkatalogu, aby zobaczyć
            zdjęcia.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex shrink-0 items-center justify-center self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:self-center"
        >
          Wróć
        </Link>
      </header>

      <div className="mt-8">
        <SeriesRunTiles token={session.accessToken} tiles={tiles} emptyHref="/dashboard" />
      </div>
    </div>
  );
}
