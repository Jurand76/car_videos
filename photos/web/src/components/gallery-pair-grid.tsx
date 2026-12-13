"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ConfirmDeleteDialog,
  deleteErrorMessage,
  TRASH_BUTTON_CLASS,
  TrashIcon,
} from "@/components/confirm-delete-dialog";
import { PhotoCatalogViewer } from "@/components/photo-catalog-viewer";
import { api, GeneratedFile } from "@/lib/api";
import {
  downloadName,
  resultImageUrl,
  resultThumbUrl,
  sourceImageUrl,
  sourceThumbUrl,
} from "@/lib/gallery";

type GalleryPairGridProps = {
  token: string;
  files: GeneratedFile[];
  /** Shown in the full-screen comparison. */
  viewerTitle: string;
  viewerSubtitle?: string;
  /** Single photos come from different projects, so each pair is signed with its project. */
  showProjectName?: boolean;
  /** Where to go after the last pair is deleted and the catalog no longer exists. */
  emptyHref?: string;
};

const THUMB_LABEL =
  "absolute left-1.5 top-1.5 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 shadow-sm";

function SourceThumb({ file }: { file: GeneratedFile }) {
  const [missing, setMissing] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  // An image that failed before React attached onError never reports it, so check once on mount.
  useEffect(() => {
    const image = imageRef.current;
    if (image && image.complete && image.naturalWidth === 0) setMissing(true);
  }, []);

  if (missing) {
    return (
      <span className="flex h-full w-full items-center justify-center p-3 text-center text-xs text-slate-500">
        Brak zdjęcia wzorcowego
      </span>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      ref={imageRef}
      src={sourceThumbUrl(file)}
      alt=""
      loading="lazy"
      className="h-full w-full object-cover"
      onError={() => setMissing(true)}
    />
  );
}

/** Every position is a pair: the source photo and the photo generated from it. */
export function GalleryPairGrid({
  token,
  files,
  viewerTitle,
  viewerSubtitle,
  showProjectName = false,
  emptyHref,
}: GalleryPairGridProps) {
  const router = useRouter();

  // Deleted pairs are hidden at once; the server data catches up on refresh.
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const pairs = useMemo(() => files.filter((file) => !deletedIds.has(file.id)), [files, deletedIds]);

  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const openFile = openIndex === null ? null : pairs[openIndex] ?? null;

  const [pendingDelete, setPendingDelete] = useState<{ file: GeneratedFile; position: number } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const closeViewer = useCallback(() => setOpenIndex(null), []);
  const goPrev = useCallback(() => {
    setOpenIndex((index) => (index === null ? index : Math.max(0, index - 1)));
  }, []);
  const goNext = useCallback(() => {
    setOpenIndex((index) => (index === null ? index : Math.min(pairs.length - 1, index + 1)));
  }, [pairs.length]);

  const cancelDelete = useCallback(() => {
    setPendingDelete(null);
    setDeleteError(null);
  }, []);

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      await api.deleteGeneratedFile(token, pendingDelete.file.id);
    } catch (error) {
      setDeleteError(deleteErrorMessage(error, "pozycji"));
      setDeleting(false);
      return;
    }

    const wasLast = pairs.length === 1;
    setDeletedIds((current) => new Set(current).add(pendingDelete.file.id));
    setPendingDelete(null);
    setDeleting(false);

    if (wasLast && emptyHref) {
      router.replace(emptyHref);
    } else {
      router.refresh();
    }
  }

  if (pairs.length === 0) {
    return <p className="text-sm text-slate-600">Ten katalog jest pusty.</p>;
  }

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pairs.map((file, index) => (
          <li
            key={file.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:border-teal-500 hover:shadow-md"
          >
            <button
              type="button"
              onClick={() => setOpenIndex(index)}
              aria-label={`Pozycja ${index + 1} z ${pairs.length}: porównaj zdjęcie wzorcowe i wygenerowane`}
              className="block w-full text-left outline-none ring-inset ring-brand-500 focus-visible:ring-2"
            >
              <span className="grid grid-cols-2 gap-px bg-slate-200">
                <span className="relative block aspect-[4/3] overflow-hidden bg-slate-100">
                  <SourceThumb file={file} />
                  <span className={THUMB_LABEL}>Wzorcowe</span>
                </span>
                <span className="relative block aspect-[4/3] overflow-hidden bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resultThumbUrl(file)}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <span className={THUMB_LABEL}>Wygenerowane</span>
                </span>
              </span>
            </button>
            <div className="flex items-center gap-3 py-1 pl-3 pr-1 text-xs text-slate-500">
              <span className="shrink-0 font-medium text-slate-700">Pozycja {index + 1}</span>
              {showProjectName && <span className="min-w-0 flex-1 truncate">{file.project_name}</span>}
              <button
                type="button"
                title="Usuń parę"
                aria-label={`Usuń pozycję ${index + 1}: zdjęcie wzorcowe i wygenerowane`}
                onClick={() => {
                  setDeleteError(null);
                  setPendingDelete({ file, position: index + 1 });
                }}
                className={`ml-auto ${TRASH_BUTTON_CLASS}`}
              >
                <TrashIcon />
              </button>
            </div>
          </li>
        ))}
      </ul>

      {pendingDelete && (
        <ConfirmDeleteDialog
          title={`Usunąć pozycję ${pendingDelete.position}?`}
          confirmLabel="Usuń parę"
          deleting={deleting}
          error={deleteError}
          onCancel={cancelDelete}
          onConfirm={confirmDelete}
        >
          Zdjęcie wzorcowe i wygenerowane z tej pozycji zostaną trwale usunięte z bazy grafik. Tej
          operacji nie można cofnąć.
        </ConfirmDeleteDialog>
      )}

      {openIndex !== null && openFile && (
        <PhotoCatalogViewer
          title={viewerTitle}
          total={pairs.length}
          currentIndex={openIndex}
          subtitle={
            showProjectName ? (
              <> · {openFile.project_name}</>
            ) : viewerSubtitle ? (
              <> · {viewerSubtitle}</>
            ) : undefined
          }
          sourceUrl={sourceImageUrl(openFile)}
          resultUrl={resultImageUrl(openFile)}
          downloadHref={resultImageUrl(openFile)}
          downloadName={downloadName(openFile, openIndex)}
          onClose={closeViewer}
          onPrev={goPrev}
          onNext={goNext}
        />
      )}
    </>
  );
}
