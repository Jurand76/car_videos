import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.auction_car import AuctionCar
from app.models.user import User
from app.schemas.auction import (
    AuctionCarCreate,
    AuctionCarResponse,
    AuctionCarUpdate,
    ExchangeRates,
)
from app.services.nbp_rates import RatesUnavailable, get_rates

router = APIRouter(prefix="/auctions", tags=["auctions"])

MAX_AUCTION_CARS = 20


@router.get("/rates", response_model=ExchangeRates)
async def exchange_rates(
    fresh: bool = Query(default=False),
    user: User = Depends(get_current_user),
) -> dict:
    try:
        return await get_rates(force=fresh)
    except RatesUnavailable as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get("/cars", response_model=list[AuctionCarResponse])
async def list_auction_cars(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[AuctionCar]:
    rows = await db.execute(select(AuctionCar).order_by(AuctionCar.created_at.asc()))
    return list(rows.scalars().all())


@router.post("/cars", response_model=AuctionCarResponse, status_code=status.HTTP_201_CREATED)
async def create_auction_car(
    payload: AuctionCarCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AuctionCar:
    count = await db.scalar(select(func.count()).select_from(AuctionCar))
    if (count or 0) >= MAX_AUCTION_CARS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Lista jest pełna (max {MAX_AUCTION_CARS} aut). Usuń któreś, żeby dodać nowe.",
        )
    car = AuctionCar(**payload.model_dump(), created_by=user.id)
    db.add(car)
    await db.commit()
    await db.refresh(car)
    return car


async def _get_car(db: AsyncSession, car_id: uuid.UUID) -> AuctionCar:
    car = await db.get(AuctionCar, car_id)
    if car is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Nie znaleziono auta")
    return car


@router.put("/cars/{car_id}", response_model=AuctionCarResponse)
async def update_auction_car(
    car_id: uuid.UUID,
    payload: AuctionCarUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AuctionCar:
    car = await _get_car(db, car_id)
    for key, value in payload.model_dump().items():
        setattr(car, key, value)
    await db.commit()
    await db.refresh(car)
    return car


@router.delete("/cars/{car_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_auction_car(
    car_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    car = await _get_car(db, car_id)
    await db.delete(car)
    await db.commit()
