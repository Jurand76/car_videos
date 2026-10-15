from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

Currency = Literal["PLN", "EUR", "DKK", "SEK"]
VAT_RATES = {0, 19, 20, 21, 22, 23, 24, 25}
EXCISE_RATES = {Decimal("0"), Decimal("1.55"), Decimal("3.1"), Decimal("9.3"), Decimal("18.6")}


class AuctionCarBase(BaseModel):
    # name = opis samochodu, url = link do aukcji; wymagane przynajmniej jedno
    name: str | None = Field(default=None, max_length=1000)
    url: str | None = Field(default=None, max_length=1000)
    currency: Currency
    max_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    vat_rate: Decimal | None = None
    commission_pln: Decimal = Field(default=Decimal("1500"), ge=0, max_digits=12, decimal_places=2)
    excise_rate: Decimal = Field(default=Decimal("0"), ge=0, le=100, max_digits=5, decimal_places=2)
    transport_pln: Decimal = Field(default=Decimal("2000"), ge=0, max_digits=12, decimal_places=2)
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("vat_rate")
    @classmethod
    def _check_vat(cls, v: Decimal | None) -> Decimal | None:
        if v is not None and v not in VAT_RATES:
            raise ValueError("Dozwolone stawki VAT: 0, 19, 20, 21, 22, 23, 24, 25%")
        return v

    @field_validator("excise_rate")
    @classmethod
    def _check_excise(cls, v: Decimal) -> Decimal:
        if v not in EXCISE_RATES:
            raise ValueError("Dozwolone stawki akcyzy: brak, 1,55, 3,1, 9,3, 18,6%")
        return v

    @field_validator("url", "name", "notes")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip() or None

    @model_validator(mode="after")
    def _url_or_description(self) -> "AuctionCarBase":
        if not self.url and not self.name:
            raise ValueError("Podaj link do aukcji albo opis samochodu")
        return self


class AuctionCarCreate(AuctionCarBase):
    pass


class AuctionCarUpdate(AuctionCarBase):
    pass


class AuctionCarResponse(AuctionCarBase):
    id: UUID
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ExchangeRates(BaseModel):
    """Średnie kursy NBP (tabela A): ile PLN za 1 jednostkę waluty."""

    table_no: str
    effective_date: str
    EUR: float
    DKK: float
    SEK: float
    fetched_at: datetime
