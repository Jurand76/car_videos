export const AUCTION_CURRENCIES = ["PLN", "EUR", "DKK", "SEK"] as const;
export type AuctionCurrency = (typeof AUCTION_CURRENCIES)[number];

/** Stawki VAT do wyboru przy cenie maksymalnej. null = cena bez VAT. */
export const AUCTION_VAT_RATES = [0, 19, 20, 21, 22, 23, 24, 25] as const;

/** Kraje (z interesujących nas), w których obowiązuje dana stawka podstawowa VAT */
export const VAT_RATE_COUNTRIES: Record<number, string> = {
  19: "niemcy",
  20: "francja",
  21: "holandia, belgia",
  22: "włochy",
  25: "dania, szwecja",
};

export const PL_VAT_RATE = 23;
export const DEFAULT_COMMISSION_PLN = 1500;
export const DEFAULT_TRANSPORT_PLN = 2000;

/** Kurs PLN za 1 jednostkę waluty (PLN = 1) */
export type AuctionRates = Record<AuctionCurrency, number>;

export type AuctionCalcInput = {
  currency: AuctionCurrency;
  maxPrice: number;
  /** Stawka VAT zawarta w cenie aukcji (%), null = bez VAT */
  vatRate: number | null;
  /** Prowizja netto w PLN */
  commissionPln: number;
  /** Akcyza w % */
  exciseRate: number;
  /** Transport netto w PLN */
  transportPln: number;
};

export type AuctionCalcResult = {
  rate: number;
  /** Cena maksymalna przeliczona na PLN (tak jak na aukcji, z VAT jeśli jest) */
  pricePln: number;
  /** Cena auta bez zagranicznego VAT (przy braku VAT = pricePln) */
  carNetPln: number;
  /** Akcyza liczona od ceny auta netto */
  excisePln: number;
  transportPln: number;
  commissionPln: number;
  /** Suma przed polskim VAT */
  subtotalPln: number;
  /** Polski VAT 23% od sumy netto */
  plVatPln: number;
  totalPln: number;
};

/**
 * Wycena auta z licytacji.
 *
 * Netto:  auto netto + akcyza + transport netto + prowizja netto
 *         (auto netto = cena×kurs, a przy VAT na aukcji cena×kurs / (1+VAT))
 * Brutto: netto × 1,23 (polski VAT)
 *
 * Akcyza = % od ceny auta netto w PLN.
 */
export function calcAuction(input: AuctionCalcInput, rates: AuctionRates): AuctionCalcResult {
  const rate = rates[input.currency];
  const pricePln = input.maxPrice * rate;
  const hasVat = input.vatRate !== null;
  const carNetPln = hasVat ? pricePln / (1 + (input.vatRate as number) / 100) : pricePln;
  const excisePln = carNetPln * (input.exciseRate / 100);
  const subtotalPln = carNetPln + excisePln + input.transportPln + input.commissionPln;
  const plVatPln = subtotalPln * (PL_VAT_RATE / 100);
  return {
    rate,
    pricePln,
    carNetPln,
    excisePln,
    transportPln: input.transportPln,
    commissionPln: input.commissionPln,
    subtotalPln,
    plVatPln,
    totalPln: subtotalPln + plVatPln,
  };
}

/** "3,1" / "3.1" / "100 000" → number; puste/nieprawidłowe → NaN */
export function parseDecimal(value: string): number {
  const cleaned = value.replace(/\s/g, "").replace(",", ".");
  if (cleaned === "") return NaN;
  return Number(cleaned);
}

const plnFmt = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });

export const formatPln = (v: number) => `${plnFmt.format(Math.round(v))} zł`;
export const formatNumber = (v: number) => numFmt.format(v);
