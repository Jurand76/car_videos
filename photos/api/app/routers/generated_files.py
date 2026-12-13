import logging
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.generated_file import MAX_GENERATED_FILES_PER_USER, GeneratedFile
from app.models.photo_series_item import PhotoSeriesItem
from app.models.project import Project
from app.models.user import User
from app.schemas.generated_file import GeneratedFileResponse, GeneratedFilesDeleteRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/generated-files", tags=["generated-files"])

GalleryScope = Literal["renders", "series", "all"]

MAX_GALLERY_FILES = 10000


def _media_type(path: str) -> str:
    if path.endswith(".png"):
        return "image/png"
    if path.endswith(".webp"):
        return "image/webp"
    return "image/jpeg"


def _remove_archived_files(paths: list[str | None]) -> None:
    """Delete archive copies from disk. Call after the commit: a leftover file is
    harmless, a row without its file is not."""
    for path_str in paths:
        if not path_str:
            continue
        try:
            Path(path_str).unlink(missing_ok=True)
        except OSError:
            logger.warning("Could not remove archived file: %s", path_str)


@router.get("", response_model=list[GeneratedFileResponse])
async def list_generated_files(
    scope: GalleryScope = Query(default="renders"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[GeneratedFile]:
    query = select(GeneratedFile).where(GeneratedFile.user_id == current_user.id)

    if scope == "series":
        query = query.where(GeneratedFile.project_type == "photo_series")
    elif scope == "renders":
        query = query.where(GeneratedFile.project_type == "advanced")
        query = query.order_by(GeneratedFile.created_at.desc()).limit(MAX_GENERATED_FILES_PER_USER)
        result = await db.execute(query)
        return list(result.scalars().all())

    # The gallery groups files into runs itself, so it needs all of them; the cap is a safety net.
    query = query.order_by(GeneratedFile.created_at.desc()).limit(MAX_GALLERY_FILES)

    result = await db.execute(query)
    return list(result.scalars().all())


@router.get("/{file_id}/file")
async def get_generated_file(
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    result = await db.execute(
        select(GeneratedFile).where(
            GeneratedFile.id == file_id,
            GeneratedFile.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None or not Path(entry.file_path).exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plik nie znaleziony")

    return FileResponse(entry.file_path, media_type=_media_type(entry.file_path))


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_generated_file(
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Remove one gallery position: the generated photo and its archived source photo.

    Both files are archive copies owned by this entry, so the project and its
    photos are not affected.
    """
    result = await db.execute(
        select(GeneratedFile).where(
            GeneratedFile.id == file_id,
            GeneratedFile.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plik nie znaleziony")

    paths = [entry.file_path, entry.source_file_path]
    await db.delete(entry)
    await db.commit()
    _remove_archived_files(paths)


@router.post("/bulk-delete", status_code=status.HTTP_204_NO_CONTENT)
async def delete_generated_files(
    payload: GeneratedFilesDeleteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Remove many gallery positions at once, e.g. a whole generation run.

    Ids that do not exist or belong to another user are skipped.
    """
    result = await db.execute(
        select(GeneratedFile).where(
            GeneratedFile.user_id == current_user.id,
            GeneratedFile.id.in_(payload.ids),
        )
    )
    entries = list(result.scalars().all())
    paths: list[str | None] = []
    for entry in entries:
        paths.extend((entry.file_path, entry.source_file_path))
        await db.delete(entry)
    await db.commit()
    _remove_archived_files(paths)


@router.get("/{file_id}/source")
async def get_generated_source_file(
    file_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    result = await db.execute(
        select(GeneratedFile).where(
            GeneratedFile.id == file_id,
            GeneratedFile.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plik nie znaleziony")

    if entry.source_file_path and Path(entry.source_file_path).exists():
        return FileResponse(entry.source_file_path, media_type=_media_type(entry.source_file_path))

    if entry.source_item_id:
        item_result = await db.execute(
            select(PhotoSeriesItem).where(PhotoSeriesItem.id == entry.source_item_id)
        )
        item = item_result.scalar_one_or_none()
        if item and Path(item.file_path).exists():
            return FileResponse(item.file_path, media_type=_media_type(item.file_path))

    if entry.project_id:
        project_result = await db.execute(select(Project).where(Project.id == entry.project_id))
        project = project_result.scalar_one_or_none()
        if project and project.car_image_path and Path(project.car_image_path).exists():
            return FileResponse(project.car_image_path, media_type=_media_type(project.car_image_path))

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Źródło nie znalezione")
