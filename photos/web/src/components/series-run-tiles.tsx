"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import {
  ConfirmDeleteDialog,
  deleteErrorMessage,
  TRASH_BUTTON_CLASS,
  TrashIcon,
} from "@/components/confirm-delete-dialog";
import { Card } from "@/components/ui/card";
import { api, GeneratedFile } from "@/lib/api";
import { photosLabel, resultImageUrl } from "@/lib/gallery";

export type SeriesRunTile = {
  id: string;
  href: string;
  /** Date and time the run was created; the name of the subfolder. */
  createdLabel: string;
  /** "Generacja nr 12" */
  numberLabel: string;
  cover: GeneratedFile;
  fileIds: string[];
};

type SeriesRunTilesProps = {
  token: string;
  tiles: SeriesRunTile[];
  /** Where to go after the last run is deleted and the catalog no longer exists. */
  emptyHref: string;
};

/** Subfolders of a series catalog: one per press of "Przetwórz wszystkie zdjęcia". */
export function SeriesRunTiles({ token, tiles, emptyHref }: SeriesRunTilesProps) {
  const router = useRouter();

  // Deleted runs are hidden at once; the server data catches up on refresh.
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const runs = useMemo(() => tiles.filter((tile) => !deletedIds.has(tile.id)), [tiles, deletedIds]);

  const [pendingDelete, setPendingDelete] = useState<SeriesRunTile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const cancelDelete = useCallback(() => {
    setPendingDelete(null);
    setDeleteError(null);
  }, []);

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      await api.deleteGeneratedFiles(token, pendingDelete.fileIds);
    } catch (error) {
      setDeleteError(deleteErrorMessage(error, "generacji"));
      setDeleting(false);
      return;
    }

    const wasLast = runs.length === 1;
    setDeletedIds((current) => new Set(current).add(pendingDelete.id));
    setPendingDelete(null);
    setDeleting(false);

    if (wasLast) {
      router.replace(emptyHref);
    } else {
      router.refresh();
    }
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {runs.map((run) => (
          <Card
            key={run.id}
            className="group !p-0 overflow-hidden transition hover:border-teal-500 hover:shadow-md"
          >
            <Link
              href={run.href}
              className="block px-[5px] pt-[5px]"
              aria-label={`Otwórz podkatalog z ${run.createdLabel}, ${photosLabel(run.fileIds.length)}`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-100">
                <Image
                  src={resultImageUrl(run.cover)}
                  alt=""
                  fill
                  unoptimized
                  loading="lazy"
                  className="rounded-lg object-cover transition group-hover:scale-[1.02]"
                  sizes="(max-width: 640px) 50vw, 20vw"
                />
                <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-8 text-xs font-medium text-white">
                  {photosLabel(run.fileIds.length)}
                </span>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-slate-900">{run.createdLabel}</p>
            </Link>
            <div className="flex items-center gap-2 pb-0.5 pl-[5px] pr-0.5">
              <p className="min-w-0 flex-1 truncate text-xs text-slate-500">{run.numberLabel}</p>
              <button
                type="button"
                title="Usuń generację"
                aria-label={`Usuń generację z ${run.createdLabel}`}
                onClick={() => {
                  setDeleteError(null);
                  setPendingDelete(run);
                }}
                className={TRASH_BUTTON_CLASS}
              >
                <TrashIcon />
              </button>
            </div>
          </Card>
        ))}
      </div>

      {pendingDelete && (
        <ConfirmDeleteDialog
          title={`Usunąć generację z ${pendingDelete.createdLabel}?`}
          confirmLabel="Usuń generację"
          deleting={deleting}
          error={deleteError}
          onCancel={cancelDelete}
          onConfirm={confirmDelete}
        >
          Cały podkatalog ({photosLabel(pendingDelete.fileIds.length)} wygenerowanych razem ze
          zdjęciami wzorcowymi) zostanie trwale usunięty z bazy grafik. Tej operacji nie można cofnąć.
        </ConfirmDeleteDialog>
      )}
    </>
  );
}
