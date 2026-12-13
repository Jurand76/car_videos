import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { DownloadGalleryButton } from "@/components/download-gallery-button";
import { GalleryPairGrid } from "@/components/gallery-pair-grid";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { photosLabel, SINGLE_CATALOG_TITLE, singlePhotos } from "@/lib/gallery";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Baza grafik — zdjęcia pojedyncze",
};

export default async function SingleCatalogPage() {
  const session = await auth();
  if (!session?.accessToken) {
    redirect("/login");
  }

  const files = singlePhotos(await api.listGeneratedFiles(session.accessToken, "renders"));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">Baza grafik</p>
          <h1 className="mt-1 text-2xl font-bold">{SINGLE_CATALOG_TITLE}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {files.length > 0 ? `${photosLabel(files.length)}. ` : ""}
            Każda pozycja to zdjęcie wzorcowe i wygenerowane z niego zdjęcie. Kliknij pozycję, aby
            porównać je w powiększeniu.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start gap-2 self-start sm:self-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Wróć
          </Link>
          {files.length > 0 && (
            <DownloadGalleryButton files={files} archiveName="zdjecia-pojedyncze" />
          )}
        </div>
      </header>

      <div className="mt-8">
        {files.length === 0 ? (
          <Card className="text-center">
            <p className="text-slate-600">Brak zdjęć pojedynczych w bazie grafik.</p>
          </Card>
        ) : (
          <GalleryPairGrid
            token={session.accessToken}
            files={files}
            viewerTitle={SINGLE_CATALOG_TITLE}
            showProjectName
          />
        )}
      </div>
    </div>
  );
}
