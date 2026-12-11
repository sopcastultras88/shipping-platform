import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

interface Vessel { id: string; name: string; }
interface Port { id: string; locode: string; name: string; }
interface Counterparty { id: string; name: string; }
interface Estimate {
  currency: string; revenue: number; commission: number; revenueNet: number;
  fuelCost: number; portCost: number; otherCost: number; totalCost: number;
  margin: number; marginBase: number; days: number; tcePerDay: number; breakeven: number;
}

const UNITS = ["MT", "M3", "BBL", "KG", "L"];
const CURRENCIES = ["USD", "EUR", "AZN", "RUB"];
const FUELS = ["VLSFO", "HFO", "MGO", "LSMGO"];
const CARGO = [
  { code: "bulk", label: "навалочный" },
  { code: "container", label: "контейнеры" },
  { code: "general", label: "генеральный" },
  { code: "liquid", label: "наливной" }
];

const money = (v: number) => Number(v ?? 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 });

export default function VoyageNew({ onDone }: { onDone: (id: string) => void }) {
  const [step, setStep] = useState(0);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [ports, setPorts] = useState<Port[]>([]);
  const [clients, setClients] = useState<Counterparty[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  const [vesselId, setVesselId] = useState("");
  const [number, setNumber] = useState("");
  const [plannedStart, setPlannedStart] = useState(new Date().toISOString().slice(0, 10));
  const [plannedEnd, setPlannedEnd] = useState(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));

  const [loadPortId, setLoadPortId] = useState("");
  const [dischargePortId, setDischargePortId] = useState("");
  const [via, setVia] = useState<string[]>([]);
  const [cargoName, setCargoName] = useState("Пшеница");
  const [cargoType, setCargoType] = useState("bulk");
  const [quantity, setQuantity] = useState("5000");
  const [unitCode, setUnitCode] = useState("MT");
  const [freightBasis, setFreightBasis] = useState<"per_unit" | "lumpsum">("per_unit");
  const [freightRate, setFreightRate] = useState("28");
  const [currency, setCurrency] = useState("USD");
  const [fxRate, setFxRate] = useState("1");
  const [commissionPct, setCommissionPct] = useState("2.5");
  const [chartererId, setChartererId] = useState("");

  const [costs, setCosts] = useState({ port: "12000", agency: "3000", charter: "0", crew: "5000", other: "0" });
  const [fuel, setFuel] = useState({ VLSFO: { mt: "100", price: "600" }, HFO: { mt: "0", price: "0" }, MGO: { mt: "10", price: "900" }, LSMGO: { mt: "0", price: "0" } });

  useEffect(() => {
    api<{ items: Vessel[] }>("/api/core/masterdata/vessels").then((d) => { setVessels(d.items); setVesselId((v) => v || d.items[0]?.id || ""); }).catch(() => undefined);
    api<{ items: Port[] }>("/api/core/masterdata/ports").then((d) => { setPorts(d.items); setLoadPortId((v) => v || d.items[0]?.id || ""); setDischargePortId((v) => v || d.items[1]?.id || ""); }).catch(() => undefined);
    api<{ items: Counterparty[] }>("/api/core/masterdata/counterparties").then((d) => setClients(d.items)).catch(() => undefined);
  }, []);

  const body = useMemo(() => ({
    vesselId, number: number.trim() || undefined, plannedStart, plannedEnd,
    loadPortId, dischargePortId, viaPortIds: via.filter(Boolean),
    terms: {
      chartererId: chartererId || undefined,
      cargoName, cargoType, quantity: Number(quantity), unitCode,
      freightBasis, freightRate: Number(freightRate), currency,
      fxRate: Number(fxRate || 1), commissionPct: Number(commissionPct || 0)
    },
    costs: Object.entries(costs)
      .filter(([, v]) => Number(v) > 0)
      .map(([category, v]) => ({ category, amount: Number(v) })),
    fuel: FUELS.filter((f) => Number(fuel[f as keyof typeof fuel]?.mt) > 0).map((f) => ({
      fuelType: f, plannedMt: Number(fuel[f as keyof typeof fuel].mt), pricePerMt: Number(fuel[f as keyof typeof fuel].price)
    }))
  }), [vesselId, number, plannedStart, plannedEnd, loadPortId, dischargePortId, via, chartererId, cargoName, cargoType, quantity, unitCode, freightBasis, freightRate, currency, fxRate, commissionPct, costs, fuel]);

  useEffect(() => {
    if (!vesselId || Number(freightRate) < 0) return;
    const timer = setTimeout(() => {
      api<Estimate>("/api/modules/voyage-ops/voyages/estimate", { method: "POST", body: JSON.stringify(body) })
        .then(setEstimate)
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [body, vesselId, freightRate]);

  async function submit() {
    setBusy(true);
    try {
      const created = await api<{ voyageId: string }>("/api/modules/voyage-ops/voyages/full", { method: "POST", body: JSON.stringify(body) });
      onDone(created.voyageId);
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }

  function addVia() { if (via.length < 3) setVia([...via, ports[0]?.id ?? ""]); }

  const steps = ["Судно и рейс", "Груз и порты", "Расходы и топливо", "Проверка"];

  return (
    <section>
      <div className="row between">
        <button className="link" onClick={() => (location.hash = "/voyages")}>← К рейсам</button>
        <span className="muted">Шаг {step + 1} из 4</span>
      </div>
      <h2>Новый рейс</h2>
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {steps.map((s, i) => (
          <button key={s} className={"chip" + (i === step ? " primary" : "")} onClick={() => setStep(i)}>{i + 1}. {s}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: 16 }}>
        <div>
          {step === 0 && (
            <div className="card">
              <label className="muted">Судно</label>
              <select value={vesselId} onChange={(e) => setVesselId(e.target.value)}>
                {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <label className="muted">Номер рейса (пусто — подставится автоматически)</label>
              <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="VOY-2026-..." />
              <div className="row">
                <div style={{ flex: 1 }}><label className="muted">Начало</label><input type="date" value={plannedStart} onChange={(e) => setPlannedStart(e.target.value)} /></div>
                <div style={{ flex: 1 }}><label className="muted">Окончание</label><input type="date" value={plannedEnd} onChange={(e) => setPlannedEnd(e.target.value)} /></div>
              </div>
              <label className="muted">Заказчик (необязательно)</label>
              <select value={chartererId} onChange={(e) => setChartererId(e.target.value)}>
                <option value="">— не указан —</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          {step === 1 && (
            <div className="card">
              <div className="row">
                <div style={{ flex: 1 }}><label className="muted">Порт погрузки</label>
                  <select value={loadPortId} onChange={(e) => setLoadPortId(e.target.value)}>
                    {ports.map((p) => <option key={p.id} value={p.id}>{p.locode} · {p.name}</option>)}
                  </select></div>
                <div style={{ flex: 1 }}><label className="muted">Порт выгрузки</label>
                  <select value={dischargePortId} onChange={(e) => setDischargePortId(e.target.value)}>
                    {ports.map((p) => <option key={p.id} value={p.id}>{p.locode} · {p.name}</option>)}
                  </select></div>
              </div>
              {via.map((v, i) => (
                <div key={i} className="row">
                  <select style={{ flex: 1 }} value={v} onChange={(e) => setVia(via.map((x, j) => (j === i ? e.target.value : x)))}>
                    {ports.map((p) => <option key={p.id} value={p.id}>{p.locode} · {p.name}</option>)}
                  </select>
                  <button className="chip" onClick={() => setVia(via.filter((_, j) => j !== i))}>Убрать</button>
                </div>
              ))}
              {via.length < 3 && <button className="chip" onClick={addVia}>+ промежуточный порт</button>}
              <hr />
              <div className="row">
                <div style={{ flex: 2 }}><label className="muted">Груз</label><input value={cargoName} onChange={(e) => setCargoName(e.target.value)} /></div>
                <div style={{ flex: 1 }}><label className="muted">Тип</label>
                  <select value={cargoType} onChange={(e) => setCargoType(e.target.value)}>
                    {CARGO.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                  </select></div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><label className="muted">Количество</label><input value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
                <div style={{ flex: 1 }}><label className="muted">Единица</label>
                  <select value={unitCode} onChange={(e) => setUnitCode(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><label className="muted">Базис</label>
                  <select value={freightBasis} onChange={(e) => setFreightBasis(e.target.value as "per_unit" | "lumpsum")}>
                    <option value="per_unit">за единицу</option><option value="lumpsum">люмпсум</option>
                  </select></div>
                <div style={{ flex: 1 }}><label className="muted">Ставка</label><input value={freightRate} onChange={(e) => setFreightRate(e.target.value)} /></div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><label className="muted">Валюта</label>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div style={{ flex: 1 }}><label className="muted">Курс к USD</label><input value={fxRate} onChange={(e) => setFxRate(e.target.value)} /></div>
                <div style={{ flex: 1 }}><label className="muted">Комиссия, %</label><input value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} /></div>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Портовые и прочие расходы</h3>
              {Object.keys(costs).map((k) => (
                <div key={k} className="row">
                  <label className="muted" style={{ flex: 1 }}>{({ port: "портовые сборы", agency: "агентские", charter: "фрахт/брокер", crew: "экипаж", other: "прочее" } as Record<string, string>)[k]}</label>
                  <input style={{ maxWidth: 160 }} value={(costs as Record<string, string>)[k]} onChange={(e) => setCosts({ ...costs, [k]: e.target.value })} />
                </div>
              ))}
              <h3>План расхода топлива</h3>
              {FUELS.map((f) => (
                <div key={f} className="row">
                  <label className="muted" style={{ width: 80 }}>{f}</label>
                  <input style={{ maxWidth: 120 }} placeholder="тонн" value={fuel[f as keyof typeof fuel].mt}
                    onChange={(e) => setFuel({ ...fuel, [f]: { ...fuel[f as keyof typeof fuel], mt: e.target.value } })} />
                  <input style={{ maxWidth: 120 }} placeholder="цена за тонну" value={fuel[f as keyof typeof fuel].price}
                    onChange={(e) => setFuel({ ...fuel, [f]: { ...fuel[f as keyof typeof fuel], price: e.target.value } })} />
                </div>
              ))}
            </div>
          )}
          {step === 3 && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Проверка</h3>
              <p className="muted">Судно: {vessels.find((v) => v.id === vesselId)?.name ?? "—"}</p>
              <p className="muted">Маршрут: {[loadPortId, ...via, dischargePortId].map((id) => ports.find((p) => p.id === id)?.locode ?? "?").join(" → ")}</p>
              <p className="muted">Груз: {cargoName}, {quantity} {unitCode}, ставка {freightRate} {currency} ({freightBasis === "per_unit" ? "за единицу" : "люмпсум"})</p>
              <p className="muted">Даты: {plannedStart} — {plannedEnd}</p>
              <button className="primary" disabled={busy} onClick={submit}>Создать рейс</button>
            </div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="chip" disabled={step === 0} onClick={() => setStep(step - 1)}>Назад</button>
            <button className="chip" disabled={step === 3} onClick={() => setStep(step + 1)}>Далее</button>
          </div>
        </div>
        <aside className="card" style={{ position: "sticky", top: 16, alignSelf: "start" }}>
          <h3 style={{ marginTop: 0 }}>Оценка рейса</h3>
          {estimate ? (
            <>
              <p className="muted">Доход<br /><strong style={{ fontSize: 20 }}>{money(estimate.revenue)} {estimate.currency}</strong></p>
              <p className="muted">Комиссия<br />{money(estimate.commission)} {estimate.currency}</p>
              <p className="muted">Затраты<br /><strong>{money(estimate.totalCost)} {estimate.currency}</strong></p>
              <p className="muted">Топливо {money(estimate.fuelCost)} · порт {money(estimate.portCost)} · прочее {money(estimate.otherCost)}</p>
              <p className="muted">Маржа<br /><strong style={{ fontSize: 20 }} className={estimate.margin < 0 ? "error" : ""}>{money(estimate.margin)} {estimate.currency}</strong></p>
              <p className="muted">TCE в сутки<br /><strong>{money(estimate.tcePerDay)} {estimate.currency}</strong> · дней {estimate.days}</p>
              <p className="muted">Безубыточная ставка<br />{money(estimate.breakeven)} {estimate.currency}</p>
            </>
          ) : <p className="muted">Заполните данные — расчёт появится здесь</p>}
        </aside>
      </div>
    </section>
  );
}