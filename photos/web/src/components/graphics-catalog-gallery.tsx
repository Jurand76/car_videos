import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { GeneratedFile } from "@/lib/api";
import { resultThumbUrl } from "@/lib/gallery";

const CATALOG_IMAGE_WRAP = "px-[5px] pt-[5px] pb-1";
const CATALOG_TEXT_WRAP = "px-[5px] pb-1";

export type CatalogTile = {
  key: string;
  kind: "series" | "single";
  href: string;
  title: string;
  /** Text over the cover, e.g. "12 zdjęć". */
  countLabel: string;
  /** Second line under the title; a date and time unless stated otherwise. */
  caption: string;
  cover: GeneratedFile;
};

type GraphicsCatalogGalleryProps = {
  tiles: CatalogTile[];
  /** Dashboard tiles open the catalog in a new tab; tiles inside a catalog stay in it. */
  newTab?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
};

function SeriesStackIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden
    >
      <rect x="14" y="8" width="24" height="18" rx="3" stroke="currentColor" strokeWidth="2" opacity="0.45" />
      <rect x="10" y="14" width="24" height="18" rx="3" stroke="currentColor" strokeWidth="2" opacity="0.7" />
      <rect x="6" y="20" width="24" height="18" rx="3" stroke="currentColor" strokeWidth="2.5" />
      <path d="M12 32h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function GraphicsCatalogGallery({
  tiles,
  newTab = false,
  emptyTitle = "Brak katalogów w bazie grafik.",
  emptyHint = "Po wygenerowaniu zdjęć pojedynczych lub przetworzeniu serii wyniki trafią tutaj jako katalogi.",
}: GraphicsCatalogGalleryProps) {
  if (tiles.length === 0) {
    return (
      <Card className="text-center">
        <p className="text-slate-600">{emptyTitle}</p>
        <p className="mt-1 text-sm text-slate-500">{emptyHint}</p>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {tiles.map((tile) => {
        const isSingle = tile.kind === "single";

        return (
          <Card
            key={tile.key}
            className={clsx(
              "group !p-0 overflow-hidden transition hover:shadow-md",
              isSingle ? "hover:border-violet-500" : "hover:border-teal-500",
            )}
          >
            <Link
              href={tile.href}
              target={newTab ? "_blank" : undefined}
              rel={newTab ? "noopener" : undefined}
              className="block"
              aria-label={`Otwórz katalog: ${tile.title}${newTab ? " (nowe okno)" : ""}`}
            >
              <div className={CATALOG_IMAGE_WRAP}>
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-100">
                  <Image
                    src={resultThumbUrl(tile.cover)}
                    alt=""
                    fill
                    unoptimized
                    loading="lazy"
                    className="rounded-lg object-cover transition group-hover:scale-[1.02]"
                    sizes="(max-width: 640px) 50vw, 20vw"
                  />
                  {!isSingle && (
                    <span className="absolute right-1.5 top-1.5 rounded-lg bg-white/90 p-1.5 text-teal-600 shadow-sm">
                      <SeriesStackIcon className="h-5 w-5" />
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-8 text-xs font-medium text-white">
                    {tile.countLabel}
                  </span>
                </div>
              </div>
              <div className={CATALOG_TEXT_WRAP}>
                <p className="truncate text-sm font-semibold text-slate-900">{tile.title}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500">{tile.caption}</p>
              </div>
            </Link>
          </Card>
        );
      })}
    </div>
  );
}
