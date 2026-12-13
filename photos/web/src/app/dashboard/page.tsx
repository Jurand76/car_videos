import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { CreateProjectButtons } from "@/components/create-project-buttons";
import { CatalogTile, GraphicsCatalogGallery } from "@/components/graphics-catalog-gallery";
import { OpenAiBalanceCard } from "@/components/openai-balance-card";
import { PromptLibrary } from "@/components/prompt-library";
import { ProjectsList } from "@/components/projects-list";
import { Card } from "@/components/ui/card";
import { api, GeneratedFile, Project, SavedPrompt } from "@/lib/api";
import { formatPlDateTime } from "@/lib/format-date";
import {
  buildSeriesCatalogs,
  MAX_SERIES_CATALOGS,
  photosLabel,
  seriesCatalogHref,
  SINGLE_CATALOG_HREF,
  SINGLE_CATALOG_TITLE,
  singlePhotos,
} from "@/lib/gallery";

function buildCatalogTiles(files: GeneratedFile[]): CatalogTile[] {
  const tiles: Array<CatalogTile & { latestAt: string }> = buildSeriesCatalogs(files)
    .slice(0, MAX_SERIES_CATALOGS)
    .map((catalog) => ({
      key: catalog.projectId,
      kind: "series",
      href: seriesCatalogHref(catalog.projectId),
      title: catalog.title,
      countLabel: photosLabel(catalog.photoCount),
      caption: formatPlDateTime(catalog.latestAt),
      cover: catalog.cover,
      latestAt: catalog.latestAt,
    }));

  const singles = singlePhotos(files);
  if (singles.length > 0) {
    tiles.push({
      key: "single",
      kind: "single",
      href: SINGLE_CATALOG_HREF,
      title: SINGLE_CATALOG_TITLE,
      countLabel: photosLabel(singles.length),
      caption: formatPlDateTime(singles[0].created_at),
      cover: singles[0],
      latestAt: singles[0].created_at,
    });
  }

  return tiles.sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.accessToken) {
    redirect("/login");
  }

  let projects: Project[] = [];
  let galleryFiles: GeneratedFile[] = [];
  let savedPrompts: SavedPrompt[] = [];
  let loadError: string | null = null;
  let galleryError: string | null = null;
  let promptsError: string | null = null;

  const [projectsResult, galleryResult, promptsResult] = await Promise.allSettled([
    api.listProjects(session.accessToken),
    api.listGeneratedFiles(session.accessToken, "all"),
    api.listSavedPrompts(session.accessToken),
  ]);

  if (projectsResult.status === "fulfilled") {
    projects = projectsResult.value.filter((p) => p.project_type !== "simple");
  } else {
    loadError =
      projectsResult.reason instanceof Error
        ? projectsResult.reason.message
        : "Nie udało się połączyć z API — sprawdź czy kontener api działa";
  }

  if (galleryResult.status === "fulfilled") {
    galleryFiles = galleryResult.value;
  } else {
    galleryError =
      galleryResult.reason instanceof Error
        ? galleryResult.reason.message
        : "Nie udało się załadować bazy grafik";
  }

  if (promptsResult.status === "fulfilled") {
    savedPrompts = promptsResult.value;
  } else {
    promptsError =
      promptsResult.reason instanceof Error
        ? promptsResult.reason.message
        : "Nie udało się załadować bazy promptów";
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">Zdjęcia produktowe</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tworzenie zdjęć produktowych pojedynczych lub seryjnie, na dowolnie wybranym tle
          </p>
        </div>
        <div className="relative z-10 w-full shrink-0 sm:w-80 lg:w-96">
          <OpenAiBalanceCard token={session.accessToken} />
        </div>
      </div>

      <section className="mt-10">
        <Card>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">Stwórz nowy projekt</h2>
              <p className="mt-1 text-sm text-slate-600">
                Wybierz typ projektu — pojedyncze zdjęcie lub całą serię ujęć.
              </p>
            </div>
            <CreateProjectButtons token={session.accessToken} />
          </div>
        </Card>
      </section>

      <section className="mt-12">
        <h2 className="text-lg font-semibold">Projekty użytkownika</h2>
        <p className="mt-1 text-sm text-slate-600">Twoje zapisane projekty i ich status.</p>

        {loadError && (
          <Card className="mt-4 border-red-200 bg-red-50 text-sm text-red-800">
            Nie udało się załadować projektów: {loadError}. Spróbuj odświeżyć stronę lub uruchom{" "}
            <code className="rounded bg-red-100 px-1">docker compose restart api</code>.
          </Card>
        )}

        {!loadError && projects.length === 0 ? (
          <Card className="mt-4 text-center">
            <p className="text-slate-600">Nie masz jeszcze żadnych projektów.</p>
            <p className="mt-1 text-sm text-slate-500">
              Użyj sekcji powyżej, aby utworzyć pierwszy projekt.
            </p>
          </Card>
        ) : !loadError ? (
          <div className="mt-4">
            <ProjectsList token={session.accessToken} initialProjects={projects} />
          </div>
        ) : null}
      </section>

      <section className="mt-12">
        {promptsError ? (
          <Card className="border-amber-200 bg-amber-50 text-sm text-amber-900">
            {promptsError}
          </Card>
        ) : (
          <PromptLibrary token={session.accessToken} initialPrompts={savedPrompts} />
        )}
      </section>

      <section className="mt-12">
        <div>
          <h2 className="text-lg font-semibold">Baza grafik</h2>
          <p className="mt-1 text-sm text-slate-600">
            Katalogi z projektów — kliknij katalog, aby otworzyć go w nowym oknie. W katalogu serii
            każde przetworzenie zdjęć ma osobny podkatalog z datą i godziną. Serie (max{" "}
            {MAX_SERIES_CATALOGS}) i zdjęcia pojedyncze pojawiają się tutaj automatycznie.
          </p>
        </div>
        {galleryError ? (
          <Card className="mt-4 border-amber-200 bg-amber-50 text-sm text-amber-900">
            {galleryError}
          </Card>
        ) : (
          <div className="mt-4">
            <GraphicsCatalogGallery tiles={buildCatalogTiles(galleryFiles)} newTab />
          </div>
        )}
      </section>
    </div>
  );
}
