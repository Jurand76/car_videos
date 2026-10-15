"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  api,
  AuctionCar,
  AuctionCarInput,
  ExchangeRates,
  formatFetchError,
} from "@/lib/api";
import {
  AUCTION_CURRENCIES,
  AUCTION_VAT_RATES,
  AuctionCalcInput,
  AuctionCurrency,
  AuctionRates,
  calcAuction,
  DEFAULT_COMMISSION_PLN,
  DEFAULT_TRANSPORT_PLN,
  formatNumber,
  formatPln,
  parseDecimal,
  PL_VAT_RATE,
  VAT_RATE_COUNTRIES,
} from "@/lib/auction-calc";

const MAX_CARS = 20;
// Stawki akcyzy w PL; 0 = brak
const EXCISE_RATES = [0, 1.55, 3.1, 9.3, 18.6];

type FormState = {
  name: string;
  url: string;
  currency: AuctionCurrency;
  maxPrice: string;
  vat: string; // "" = bez VAT, inaczej stawka
  commission: string;
  excise: string;
  transport: string;
  notes: string;
};

const EMPTY_FORM: FormState = {
  name: "",
  url: "",
  currency: "EUR",
  maxPrice: "",
  vat: "",
  commission: String(DEFAULT_COMMISSION_PLN),
  excise: "0",
  transport: String(DEFAULT_TRANSPORT_PLN),
  notes: "",
};

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-500 focus:ring-2";
const labelClass = "block text-xs font-medium text-slate-600 mb-1";

function carToCalcInput(car: AuctionCar): AuctionCalcInput {
  return {
    currency: car.currency,
    maxPrice: Number(car.max_price),
    vatRate: car.vat_rate === null ? null : Number(car.vat_rate),
    commissionPln: Number(car.commission_pln),
    exciseRate: Number(car.excise_rate),
    transportPln: Number(car.transport_pln),
  };
}

function carToForm(car: AuctionCar): FormState {
  const n = (v: string) => formatNumber(Number(v)).replace(/\s/g, "");
  return {
    name: car.name ?? "",
    url: car.url ?? "",
    currency: car.currency,
    maxPrice: n(car.max_price),
    vat: car.vat_rate === null ? "" : String(Number(car.vat_rate)),
    commission: n(car.commission_pln),
    excise: String(Number(car.excise_rate)),
    transport: n(car.transport_pln),
    notes: car.notes ?? "",
  };
}

/** Zwraca dane do API albo komunikat błędu */
function formToInput(f: FormState): AuctionCarInput | string {
  const url = f.url.trim();
  const name = f.name.trim();
  if (!url && !name) return "Podaj link do aukcji albo opis samochodu";
  const maxPrice = parseDecimal(f.maxPrice);
  if (!(maxPrice > 0)) return "Podaj cenę maksymalną";
  const num = (v: string) => (v.trim() === "" ? 0 : parseDecimal(v));
  const commission = num(f.commission);
  const excise = num(f.excise);
  const transport = num(f.transport);
  if ([commission, excise, transport].some((v) => Number.isNaN(v) || v < 0)) {
    return "Prowizja, akcyza i transport muszą być liczbami ≥ 0";
  }
  if (!EXCISE_RATES.includes(excise)) return "Wybierz stawkę akcyzy z listy";
  return {
    name: name || null,
    url: url || null,
    currency: f.currency,
    max_price: Math.round(maxPrice * 100) / 100,
    vat_rate: f.vat === "" ? null : Number(f.vat),
    commission_pln: Math.round(commission * 100) / 100,
    excise_rate: Math.round(excise * 100) / 100,
    transport_pln: Math.round(transport * 100) / 100,
    notes: f.notes.trim() || null,
  };
}

function hrefOf(text: string): string {
  const t = text.trim();
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/** Krótki opis wiersza: opis albo host linku */
function carLabel(car: AuctionCar): string {
  if (car.name) return car.name;
  return car.url ? hostLabel(car.url) : "";
}

function hostLabel(url: string): string {
  try {
    return new URL(hrefOf(url)).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function AuctionsClient({ token }: { token: string }) {
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [ratesLoading, setRatesLoading] = useState(false);

  const [cars, setCars] = useState<AuctionCar[]>([]);
  const [carsLoading, setCarsLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<AuctionCar | null>(null);
  const [notesCar, setNotesCar] = useState<AuctionCar | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRates = useCallback(
    async (fresh = false) => {
      setRatesLoading(true);
      setRatesError(null);
      try {
        setRates(await api.getExchangeRates(token, { fresh }));
      } catch (err) {
        setRatesError(formatFetchError(err));
      } finally {
        setRatesLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void loadRates();
    api
      .listAuctionCars(token)
      .then(setCars)
      .catch((err) => setListError(formatFetchError(err)))
      .finally(() => setCarsLoading(false));
  }, [token, loadRates]);

  const rateMap: AuctionRates | null = rates
    ? { PLN: 1, EUR: rates.EUR, DKK: rates.DKK, SEK: rates.SEK }
    : null;

  const preview = useMemo(() => {
    if (!rateMap) return null;
    const input = formToInput(form);
    if (typeof input === "string") return null;
    return calcAuction(
      {
        currency: input.currency,
        maxPrice: input.max_price,
        vatRate: input.vat_rate,
        commissionPln: input.commission_pln,
        exciseRate: input.excise_rate,
        transportPln: input.transport_pln,
      },
      rateMap,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, rates]);

  const set = (key: keyof FormState) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const input = formToInput(form);
    if (typeof input === "string") {
      setFormError(input);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingId) {
        const updated = await api.updateAuctionCar(token, editingId, input);
        setCars((list) => list.map((c) => (c.id === updated.id ? updated : c)));
      } else {
        const created = await api.createAuctionCar(token, input);
        setCars((list) => [...list, created]);
      }
      resetForm();
    } catch (err) {
      setFormError(formatFetchError(err));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(car: AuctionCar) {
    setEditingId(car.id);
    setForm(carToForm(car));
    setFormError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const car = toDelete;
    setDeleting(true);
    try {
      await api.deleteAuctionCar(token, car.id);
      setCars((list) => list.filter((c) => c.id !== car.id));
      if (editingId === car.id) resetForm();
      setToDelete(null);
    } catch (err) {
      setListError(formatFetchError(err));
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const full = cars.length >= MAX_CARS && !editingId;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Licytacje</h1>
          <p className="mt-1 text-sm text-slate-600">
            Śledzone auta z aukcji i wyliczenie ceny w Polsce: akcyza,
            transport, prowizja i VAT.
          </p>
        </div>
        <RatesBar
          rates={rates}
          error={ratesError}
          loading={ratesLoading}
          onRefresh={() => void loadRates(true)}
        />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <Card>
            <form onSubmit={handleSubmit} noValidate>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">
                  {editingId ? "Edytuj auto" : "Dodaj auto do śledzenia"}
                </h2>
                <span className="text-xs text-slate-500">
                  {cars.length}/{MAX_CARS} aut
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="a-url">
                    URL aukcji
                  </label>
                  <input
                    id="a-url"
                    type="text"
                    placeholder="https://…"
                    className={inputClass}
                    value={form.url}
                    onChange={(e) => set("url")(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="a-name">
                    albo opis samochodu
                  </label>
                  <input
                    id="a-name"
                    type="text"
                    placeholder="np. Volvo XC60 2021, 2.0 D4, 120 tys. km"
                    className={inputClass}
                    value={form.name}
                    onChange={(e) => set("name")(e.target.value)}
                  />
                </div>

                <div>
                  <label className={labelClass} htmlFor="a-currency">
                    Waluta
                  </label>
                  <select
                    id="a-currency"
                    className={inputClass}
                    value={form.currency}
                    onChange={(e) => set("currency")(e.target.value)}
                  >
                    {AUCTION_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="a-price">
                    Cena maksymalna ({form.currency}) *
                  </label>
                  <input
                    id="a-price"
                    inputMode="decimal"
                    placeholder="0"
                    className={inputClass}
                    value={form.maxPrice}
                    onChange={(e) => set("maxPrice")(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="a-vat">
                    VAT w cenie
                  </label>
                  <select
                    id="a-vat"
                    className={inputClass}
                    value={form.vat}
                    onChange={(e) => set("vat")(e.target.value)}
                  >
                    <option value="">Bez VAT</option>
                    {AUCTION_VAT_RATES.map((r) => (
                      <option key={r} value={String(r)}>
                        VAT {r}%
                        {VAT_RATE_COUNTRIES[r]
                          ? ` (${VAT_RATE_COUNTRIES[r]})`
                          : ""}
                      </option>
                    ))}
                  </select>
                  {form.vat !== "" && VAT_RATE_COUNTRIES[Number(form.vat)] && (
                    <p className="mt-1 text-xs text-slate-500">
                      {VAT_RATE_COUNTRIES[Number(form.vat)]}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelClass} htmlFor="a-commission">
                    Prowizja (PLN netto)
                  </label>
                  <input
                    id="a-commission"
                    inputMode="decimal"
                    className={inputClass}
                    value={form.commission}
                    onChange={(e) => set("commission")(e.target.value)}
                  />
                </div>

                <div>
                  <label className={labelClass} htmlFor="a-excise">
                    Akcyza (%)
                  </label>
                  <select
                    id="a-excise"
                    className={inputClass}
                    value={form.excise}
                    onChange={(e) => set("excise")(e.target.value)}
                  >
                    {EXCISE_RATES.map((v) => (
                      <option key={v} value={String(v)}>
                        {v === 0 ? "Brak" : `${formatNumber(v)}%`}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="a-transport">
                    Transport (PLN netto)
                  </label>
                  <input
                    id="a-transport"
                    inputMode="decimal"
                    placeholder="0"
                    className={inputClass}
                    value={form.transport}
                    onChange={(e) => set("transport")(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <div className="w-full rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="text-slate-500">Cena końcowa: </span>
                    {preview ? (
                      <>
                        <span className="font-semibold text-slate-900">
                          {formatPln(preview.subtotalPln)}
                        </span>
                        <span className="text-slate-500"> netto / </span>
                        <span className="font-semibold text-slate-900">
                          {formatPln(preview.totalPln)}
                        </span>
                        <span className="text-slate-500"> brutto</span>
                        <span className="ml-1 text-xs text-slate-500">
                          (+{PL_VAT_RATE}% VAT)
                        </span>
                      </>
                    ) : (
                      <span className="font-semibold text-slate-900">—</span>
                    )}
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className={labelClass} htmlFor="a-notes">
                    Uwagi
                  </label>
                  <textarea
                    id="a-notes"
                    rows={3}
                    placeholder="np. uszkodzony zderzak, brak drugiego kluczyka, termin licytacji…"
                    className={`${inputClass} resize-y`}
                    value={form.notes}
                    onChange={(e) => set("notes")(e.target.value)}
                  />
                </div>
              </div>

              {formError && (
                <p className="mt-3 text-sm text-red-600">{formError}</p>
              )}

              <div className="mt-4 flex flex-wrap justify-end gap-2">
                {editingId && (
                  <Button type="button" variant="secondary" onClick={resetForm}>
                    Anuluj
                  </Button>
                )}
                <Button type="submit" loading={saving} disabled={full}>
                  {editingId
                    ? "Zapisz zmiany"
                    : full
                      ? "Lista pełna (20/20)"
                      : "Dodaj do listy"}
                </Button>
              </div>
            </form>
          </Card>
        </div>

        <aside>
          <Card className="xl:sticky xl:top-6">
            <h2 className="text-lg font-semibold">Kalkulator</h2>
            <p className="mt-2 text-sm text-slate-500">
              Szybkie przeliczenie ceny. W budowie.
            </p>
          </Card>
        </aside>
      </div>

      <div className="mt-6">
        <Card className="p-0">
          <div className="px-6 pt-5">
            <h2 className="text-lg font-semibold">Śledzone auta</h2>
            {listError && (
              <p className="mt-2 text-sm text-red-600">{listError}</p>
            )}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Auto</th>
                  <th className="px-3 py-2 text-right font-medium">Cena max</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Auto netto
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Akcyza</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Transport
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Prowizja</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Razem netto
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Razem brutto
                    <span className="block text-[10px] font-normal normal-case">
                      VAT {PL_VAT_RATE}%
                    </span>
                  </th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carsLoading ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-3 py-6 text-center text-slate-500"
                    >
                      Ładowanie…
                    </td>
                  </tr>
                ) : cars.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-3 py-6 text-center text-slate-500"
                    >
                      Brak aut na liście. Dodaj pierwsze powyżej.
                    </td>
                  </tr>
                ) : (
                  cars.map((car, i) => {
                    const input = carToCalcInput(car);
                    const r = rateMap ? calcAuction(input, rateMap) : null;
                    const dash = <span className="text-slate-400">—</span>;
                    return (
                      <tr
                        key={car.id}
                        onClick={() => setNotesCar(car)}
                        title="Kliknij, żeby zobaczyć uwagi"
                        className={`cursor-pointer hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-brand-500 ${
                          editingId === car.id
                            ? "bg-brand-50"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                        <td className="max-w-[360px] px-3 py-2">
                          {car.name && (
                            <span
                              className="line-clamp-2 font-medium text-slate-900"
                              title={car.name}
                            >
                              {car.name}
                            </span>
                          )}
                          {car.url && (
                            <a
                              href={hrefOf(car.url)}
                              onClick={(e) => e.stopPropagation()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={
                                car.name
                                  ? "block truncate text-xs text-brand-600 hover:underline"
                                  : "block truncate font-medium text-brand-600 hover:underline"
                              }
                              title={car.url}
                            >
                              {hostLabel(car.url)}
                            </a>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {formatNumber(input.maxPrice)} {car.currency}
                          <span className="block text-xs text-slate-500">
                            {input.vatRate === null
                              ? "bez VAT"
                              : `VAT ${input.vatRate}%`}
                            {input.vatRate !== null &&
                              VAT_RATE_COUNTRIES[input.vatRate] && (
                                <span className="block text-[10px] text-slate-400">
                                  {VAT_RATE_COUNTRIES[input.vatRate]}
                                </span>
                              )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {r ? formatPln(r.carNetPln) : dash}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {input.exciseRate === 0 ? (
                            <span className="text-slate-500">brak</span>
                          ) : (
                            <>
                              {r ? formatPln(r.excisePln) : dash}
                              <span className="block text-xs text-slate-500">
                                {formatNumber(input.exciseRate)}%
                              </span>
                            </>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {formatPln(input.transportPln)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {formatPln(input.commissionPln)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {r ? formatPln(r.subtotalPln) : dash}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-900">
                          {r ? formatPln(r.totalPln) : dash}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              title={car.notes ? "Pokaż uwagi" : "Brak uwag"}
                              aria-label="Uwagi"
                              disabled={!car.notes}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-slate-300 disabled:hover:bg-white disabled:hover:text-slate-600"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNotesCar(car);
                              }}
                            >
                              <QuestionIcon />
                            </button>
                            <button
                              type="button"
                              title="Edytuj"
                              aria-label="Edytuj"
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:border-brand-500 hover:text-brand-600"
                              onClick={(e) => {
                                e.stopPropagation();
                                startEdit(car);
                              }}
                            >
                              <PencilIcon />
                            </button>
                            <button
                              type="button"
                              title="Usuń"
                              aria-label="Usuń"
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:border-red-400 hover:bg-red-50 hover:text-red-600"
                              onClick={(e) => {
                                e.stopPropagation();
                                setToDelete(car);
                              }}
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="px-6 py-4 text-xs text-slate-500">
            Netto: auto netto (cena × kurs, przy VAT na aukcji bez zagranicznego
            VAT) + akcyza + transport + prowizja. Brutto: netto + {PL_VAT_RATE}%
            VAT. Akcyza liczona od ceny auta netto. Kursy: średnie NBP.
          </p>
        </Card>
      </div>

      {notesCar && (
        <NotesModal
          label={carLabel(notesCar)}
          notes={notesCar.notes ?? ""}
          onClose={() => setNotesCar(null)}
        />
      )}

      {toDelete && (
        <ConfirmDeleteModal
          label={carLabel(toDelete)}
          loading={deleting}
          onCancel={() => setToDelete(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}

function ConfirmDeleteModal({
  label,
  loading,
  onCancel,
  onConfirm,
}: {
  label: string;
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loading, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onClick={() => !loading && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
            <TrashIcon />
          </div>
          <div className="min-w-0">
            <h3
              id="delete-title"
              className="text-lg font-semibold text-slate-900"
            >
              Usunąć auto z listy?
            </h3>
            <p className="mt-1 break-words text-sm text-slate-600">{label}</p>
            <p className="mt-2 text-xs text-slate-500">
              Tej operacji nie można cofnąć.
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={loading}
          >
            Anuluj
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={onConfirm}
            loading={loading}
            autoFocus
          >
            Usuń
          </Button>
        </div>
      </div>
    </div>
  );
}

function NotesModal({
  label,
  notes,
  onClose,
}: {
  label: string;
  notes: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notes-title"
        className="w-full max-w-2xl rounded-xl bg-white p-8 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="notes-title" className="text-lg font-semibold text-slate-900">
          Uwagi
        </h3>
        <p className="mt-1 break-words text-sm text-slate-500">{label}</p>
        <div className="mt-4 max-h-[70vh] min-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-5 text-base leading-relaxed text-slate-800">
          {notes ? (
            <Linkified text={notes} />
          ) : (
            <span className="text-slate-400">
              Brak uwag. Dodasz je przez edycję auta.
            </span>
          )}
        </div>
        <div className="mt-6 flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose} autoFocus>
            Zamknij
          </Button>
        </div>
      </div>
    </div>
  );
}

const LINK_RE = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;

/** Tekst z klikalnymi linkami (http(s)://… i www.…) */
function Linkified({ text }: { text: string }) {
  const parts = text.split(LINK_RE);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        // kropka/przecinek/nawias na końcu zdania nie należy do linku
        const m = part.match(/^(.*?)([.,;:!?)\]]*)$/);
        const url = m ? m[1] : part;
        const trail = m ? m[2] : "";
        return (
          <span key={i}>
            <a
              href={hrefOf(url)}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-brand-600 underline hover:text-brand-700"
            >
              {url}
            </a>
            {trail}
          </span>
        );
      })}
    </>
  );
}

function QuestionIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function RatesBar({
  rates,
  error,
  loading,
  onRefresh,
}: {
  rates: ExchangeRates | null;
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const fmt = (v: number) =>
    v.toLocaleString("pl-PL", { minimumFractionDigits: 4 });
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
      {error ? (
        <p className="text-red-600">Kursy NBP niedostępne: {error}</p>
      ) : rates ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {(["EUR", "DKK", "SEK"] as const).map((c) => (
            <span key={c} className="whitespace-nowrap">
              <span className="text-slate-500">{c}PLN</span>{" "}
              <span className="font-semibold tabular-nums">
                {fmt(rates[c])}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-slate-500">Pobieram kursy NBP…</p>
      )}
      <div className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>
          {rates
            ? `NBP, tabela ${rates.table_no} z ${rates.effective_date}`
            : " "}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="text-brand-600 hover:underline disabled:opacity-50"
        >
          {loading ? "…" : "Odśwież"}
        </button>
      </div>
    </div>
  );
}
