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
from app.services.generated_files import remove_archived_files
from app.services.thumbnails import ensure_thumbnail

router = APIRouter(prefix="/generated-files", tags=["generated-files"])

GalleryScope = Literal["renders", "series", "all"]

MAX_GALLERY_FILES = 10000


def _media_type(path: str) -> str:
    if path.endswith(".png"):
        return "image/png"
    if path.endswith(".webp"):
        return "image/webp"
    return "image/jpeg"


async def _photo_response(path: str, thumb: bool) -> FileResponse:
    """The stored photo, or its small preview when thumb is set."""
    if thumb:
        thumbnail = await ensure_thumbnail(path)
        if thumbnail is not None:
            return FileResponse(thumbnail, media_type="image/jpeg")
    return FileResponse(path, media_type=_media_type(path))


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
    thumb: bool = Query(default=False),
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

    return await _photo_response(entry.file_path, thumb)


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
    remove_archived_files(paths)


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
    remove_archived_files(paths)


@router.get("/{file_id}/source")
async def get_generated_source_file(
    file_id: uuid.UUID,
    thumb: bool = Query(default=False),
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
        return await _photo_response(entry.source_file_path, thumb)

    if entry.source_item_id:
        item_result = await db.execute(
            select(PhotoSeriesItem).where(PhotoSeriesItem.id == entry.source_item_id)
        )
        item = item_result.scalar_one_or_none()
        if item and Path(item.file_path).exists():
            return await _photo_response(item.file_path, thumb)

    if entry.project_id:
        project_result = await db.execute(select(Project).where(Project.id == entry.project_id))
        project = project_result.scalar_one_or_none()
        if project and project.car_image_path and Path(project.car_image_path).exists():
            return await _photo_response(project.car_image_path, thumb)

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Źródło nie znalezione")
