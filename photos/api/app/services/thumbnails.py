"""Small JPEG previews of stored photos, built on first use and kept on disk."""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from pathlib import Path

from PIL import Image, ImageOps

logger = logging.getLogger(__name__)

# Longest side in pixels: enough for a gallery tile on a high-density screen.
THUMBNAIL_SIZE = (640, 640)
THUMBNAIL_DIR = "thumbs"

# Decoding a phone photo takes tens of MB of RAM, and a gallery page asks for
# dozens of thumbnails at once, so only a few are built at the same time.
_build_slots = asyncio.Semaphore(2)


def thumbnail_path(original: str | Path) -> Path:
    """Where the thumbnail of a stored photo lives: thumbs/<name>.jpg next to it."""
    original = Path(original)
    return original.parent / THUMBNAIL_DIR / f"{original.stem}.jpg"


def _build(original: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(original) as image:
        # For JPEG this decodes straight to a reduced size: faster and much lighter.
        image.draft("RGB", THUMBNAIL_SIZE)
        image = ImageOps.exif_transpose(image)
        image.thumbnail(THUMBNAIL_SIZE, Image.Resampling.LANCZOS)
        if image.mode in ("RGBA", "LA", "P"):
            rgba = image.convert("RGBA")
            flat = Image.new("RGB", rgba.size, (255, 255, 255))
            flat.paste(rgba, mask=rgba.getchannel("A"))
            image = flat
        elif image.mode != "RGB":
            image = image.convert("RGB")

        # Written under a temporary name, so a reader never sees a half-written file.
        temporary = target.with_name(f"{target.stem}.{uuid.uuid4().hex}.tmp")
        try:
            image.save(temporary, "JPEG", quality=80, optimize=True, progressive=True)
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)


async def ensure_thumbnail(original: str | Path) -> Path | None:
    """Return the thumbnail of a stored photo, building it if needed.

    None means it could not be built; the caller then serves the original.
    """
    original = Path(original)
    target = thumbnail_path(original)
    if target.exists():
        return target

    async with _build_slots:
        if target.exists():
            return target
        try:
            await asyncio.to_thread(_build, original, target)
        except Exception:
            logger.warning("Could not build a thumbnail of %s", original, exc_info=True)
            return None
    return target


def remove_thumbnail(original: str | Path) -> None:
    try:
        thumbnail_path(original).unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not remove the thumbnail of %s", original)
