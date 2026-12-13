import { GeneratedFile } from "@/lib/api";

export const MAX_SERIES_CATALOGS = 5;
export const SINGLE_CATALOG_TITLE = "Zdjęcia pojedyncze";

/**
 * Files archived before runs were tracked have no batch_id. Within one run they were
 * saved seconds apart, so a longer pause between two files marks the next run.
 */
const LEGACY_RUN_GAP_MS = 2 * 60 * 1000;
const LEGACY_RUN_PREFIX = "legacy-";

/** One press of "Przetwórz wszystkie zdjęcia": a subfolder of the series catalog. */
export type SeriesRun = {
  id: string;
  items: GeneratedFile[];
  startedAt: string;
  latestAt: string;
  cover: GeneratedFile;
};

export type SeriesCatalog = {
  projectId: string;
  title: string;
  runs: SeriesRun[];
  photoCount: number;
  latestAt: string;
  cover: GeneratedFile;
};

function time(value: string): number {
  return new Date(value).getTime();
}

/** Position of the photo inside its run, taken from the label ("… #7"). */
function labelIndex(file: GeneratedFile): number {
  const match = file.label?.match(/#(\d+)$/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function toRun(id: string, files: GeneratedFile[]): SeriesRun {
  const items = [...files].sort(
    (a, b) => labelIndex(a) - labelIndex(b) || time(a.created_at) - time(b.created_at),
  );
  const times = files.map((file) => time(file.created_at));

  return {
    id,
    items,
    startedAt: new Date(Math.min(...times)).toISOString(),
    latestAt: new Date(Math.max(...times)).toISOString(),
    cover: items[0],
  };
}

function buildRuns(projectFiles: GeneratedFile[]): SeriesRun[] {
  const byBatch = new Map<string, GeneratedFile[]>();
  const legacy: GeneratedFile[] = [];

  for (const file of projectFiles) {
    if (!file.batch_id) {
      legacy.push(file);
      continue;
    }
    const list = byBatch.get(file.batch_id) ?? [];
    list.push(file);
    byBatch.set(file.batch_id, list);
  }

  const runs = [...byBatch.entries()].map(([batchId, files]) => toRun(batchId, files));

  legacy.sort((a, b) => time(a.created_at) - time(b.created_at));
  let cluster: GeneratedFile[] = [];
  const flush = () => {
    // The oldest file names the run, so the address stays the same between visits.
    if (cluster.length > 0) runs.push(toRun(`${LEGACY_RUN_PREFIX}${cluster[0].id}`, cluster));
    cluster = [];
  };
  for (const file of legacy) {
    const previous = cluster[cluster.length - 1];
    if (previous && time(file.created_at) - time(previous.created_at) > LEGACY_RUN_GAP_MS) flush();
    cluster.push(file);
  }
  flush();

  return runs.sort((a, b) => time(b.startedAt) - time(a.startedAt));
}

/** Series catalogs, one per project, newest first. Files of deleted projects are skipped. */
export function buildSeriesCatalogs(files: GeneratedFile[]): SeriesCatalog[] {
  const byProject = new Map<string, GeneratedFile[]>();

  for (const file of files) {
    if (file.project_type !== "photo_series" || !file.project_id) continue;
    const list = byProject.get(file.project_id) ?? [];
    list.push(file);
    byProject.set(file.project_id, list);
  }

  return [...byProject.entries()]
    .map(([projectId, projectFiles]) => {
      const newest = projectFiles.reduce((a, b) => (time(b.created_at) > time(a.created_at) ? b : a));
      return {
        projectId,
        title: newest.project_name || "Bez nazwy",
        runs: buildRuns(projectFiles),
        photoCount: projectFiles.length,
        latestAt: newest.created_at,
        cover: newest,
      };
    })
    .sort((a, b) => time(b.latestAt) - time(a.latestAt));
}

export function singlePhotos(files: GeneratedFile[]): GeneratedFile[] {
  return files
    .filter((file) => file.project_type === "advanced")
    .sort((a, b) => time(b.created_at) - time(a.created_at));
}

export function resultImageUrl(file: GeneratedFile): string {
  return `/api/generated-files/${file.id}?t=${encodeURIComponent(file.created_at)}`;
}

export function sourceImageUrl(file: GeneratedFile): string {
  return `/api/generated-files/${file.id}/source?t=${encodeURIComponent(file.created_at)}`;
}

/** Small previews for tiles and lists; the full photo is loaded only when opened. */
export function resultThumbUrl(file: GeneratedFile): string {
  return `${resultImageUrl(file)}&thumb=1`;
}

export function sourceThumbUrl(file: GeneratedFile): string {
  return `${sourceImageUrl(file)}&thumb=1`;
}

export function seriesCatalogHref(projectId: string): string {
  return `/dashboard/gallery/series/${projectId}`;
}

export function seriesRunHref(projectId: string, runId: string): string {
  return `/dashboard/gallery/series/${projectId}/${runId}`;
}

export const SINGLE_CATALOG_HREF = "/dashboard/gallery/single";

/** Lowercase ASCII with dashes, safe as a file name on every system. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** "2026-12-13_19-20" in Polish time: the date part of an archive name. */
export function fileDateStamp(value: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "00";

  return `${part("year")}-${part("month")}-${part("day")}_${part("hour")}-${part("minute")}`;
}

export function downloadName(file: GeneratedFile, index: number): string {
  const slug = slugify(file.project_name);
  const fallback = file.project_type === "advanced" ? "pojedyncze" : "seria";
  const date = new Date(file.created_at).toISOString().slice(0, 10);

  return `${slug || fallback}-${index + 1}-${date}.${file.file_ext || "png"}`;
}

function plural(count: number, one: string, few: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  const lastDigit = count % 10;
  const lastTwo = count % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} ${few}`;
  return `${count} ${many}`;
}

export function photosLabel(count: number): string {
  return plural(count, "zdjęcie", "zdjęcia", "zdjęć");
}

export function runsLabel(count: number): string {
  return plural(count, "generacja", "generacje", "generacji");
}
