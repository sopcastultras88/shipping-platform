import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Detail {
  voyage: { id: string; number: string; status: string; planned_start?: string };
  legs: Array<{ id: string; seq: number; distance_nm?: number; eta?: string }>;
  calls: Array<{ id: string; seq: number; arrived_at?: string; departed_at?: string }>;
  reports: Array<{ id: string; reported_at: string; speed_kn?: number; rob_mt?: number }>;
}
interface VoyageVariance {
  plannedMt: number;
  consumedMt: number;
  varianceMt: number;
  variancePct: number;
  status: string;
  byFuel: Array<{ fuel_type: string; plannedMt: number; consumedMt: number; variancePct: number; status: string }>;
}
interface HistoryEvent { id: string; actor_email: string; action: string; entity_type: string; created_at: string; hash: string; }
interface CostVariance {
  planned: number;
  actual: number;
  variance: number;
  variancePct: number;
  status: string;
  byCategory: Array<{ category: string; planned: number; actual: number; variancePct: number; status: string }>;
}
interface FuelReport {
  consumption: { totals: Record<string, number>; averagePerDay: number; records: number };
  bunkering: { planned: number; received: number; difference: number; fulfilled: number };
}
const STATUS: Record<string, string> = { planned: "план", in_progress: "в работе", completed: "завершён", cancelled: "отменён" };

export default function VoyageDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [fuel, setFuel] = useState<FuelReport | null>(null);
  const [variance, setVariance] = useState<VoyageVariance | null>(null);
  const [costs, setCosts] = useState<CostVariance | null>(null);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await api<Detail>("/api/modules/voyage-ops/voyages/" + id));
      setFuel(await api<FuelReport>("/api/modules/fuel-ops/report/" + id));
      setVariance(await api<VoyageVariance>("/api/modules/fuel-ops/voyages/" + id + "/variance"));
      setCosts(await api<CostVariance>("/api/modules/finance/voyages/" + id + "/variance"));
      setHistory((await api<{ items: HistoryEvent[] }>("/api/modules/voyage-ops/voyages/" + id + "/history")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function change(status: string) {
    setBusy(true);
    try {
      await api("/api/modules/voyage-ops/voyages/" + id + "/status", { method: "POST", body: JSON.stringify({ status }) });
      await load();
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }

  if (error && !d) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">Загрузка…</p>;

  return (
    <section>
      <div className="row between">
        <button className="link" onClick={onBack}>← К списку</button>
        <span className={"badge " + d.voyage.status}>{STATUS[d.voyage.status] ?? d.voyage.status}</span>
      </div>
      <h2>{d.voyage.number}</h2>
      <p className="muted">План: {d.voyage.planned_start ?? "—"}</p>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        {d.voyage.status === "planned" && <button className="primary" disabled={busy} onClick={() => change("in_progress")}>Начать рейс</button>}
        {d.voyage.status === "in_progress" && <button className="primary" disabled={busy} onClick={() => change("completed")}>Завершить</button>}
      </div>
      <h3>Ноги маршрута</h3>
      <table><thead><tr><th>#</th><th>Расстояние, мили</th><th>ETA</th></tr></thead><tbody>
        {d.legs.map((l) => <tr key={l.id}><td>{l.seq}</td><td>{l.distance_nm ?? "—"}</td><td className="muted">{l.eta ?? "—"}</td></tr>)}
        {d.legs.length === 0 && <tr><td colSpan={3} className="muted">Ног пока нет</td></tr>}
      </tbody></table>
      <h3>Портовые заходы</h3>
      <table><thead><tr><th>#</th><th>Прибытие</th><th>Отход</th></tr></thead><tbody>
        {d.calls.map((c) => <tr key={c.id}><td>{c.seq}</td><td className="muted">{c.arrived_at ?? "—"}</td><td className="muted">{c.departed_at ?? "—"}</td></tr>)}
        {d.calls.length === 0 && <tr><td colSpan={3} className="muted">Заходов пока нет</td></tr>}
      </tbody></table>
      <h3>Топливо</h3>
      {fuel ? (
        <div className="cards">
          <div className="card"><span className="muted">Расход</span><strong>{Object.entries(fuel.consumption.totals).map(([k, v]) => k + ": " + v + " т").join(", ") || "—"}</strong></div>
          <div className="card"><span className="muted">В сутки</span><strong>{fuel.consumption.averagePerDay} т</strong></div>
          <div className="card"><span className="muted">Бункеровка</span><strong>{fuel.bunkering.received} / {fuel.bunkering.planned} т ({fuel.bunkering.fulfilled}%)</strong></div>
        </div>
      ) : <p className="muted">Нет данных по топливу</p>}
      <h3>План и факт по топливу</h3>
      {variance && variance.byFuel.length > 0 ? (
        <div className="cards">
          <div className="card"><span className="muted">План</span><strong>{variance.plannedMt} т</strong></div>
          <div className="card"><span className="muted">Факт</span><strong>{variance.consumedMt} т</strong></div>
          <div className="card">
            <span className="muted">Расхождение</span>
            <strong className={variance.status === "critical" ? "error" : ""}>{variance.varianceMt > 0 ? "+" : ""}{variance.varianceMt} т · {variance.variancePct}%</strong>
            <span className="muted">{variance.status === "critical" ? "выше порога" : variance.status === "warning" ? "в пределах порога" : "в норме"}</span>
          </div>
        </div>
      ) : <p className="muted">План расхода не задан</p>}
      <h3>План и факт по затратам</h3>
      {costs && costs.planned > 0 ? (
        <div className="cards">
          <div className="card"><span className="muted">Смета</span><strong>{costs.planned.toLocaleString("ru-RU")}</strong></div>
          <div className="card"><span className="muted">Утверждено</span><strong>{costs.actual.toLocaleString("ru-RU")}</strong></div>
          <div className="card">
            <span className="muted">Отклонение</span>
            <strong className={costs.status === "critical" ? "error" : ""}>{costs.variance > 0 ? "+" : ""}{costs.variance.toLocaleString("ru-RU")} · {costs.variancePct}%</strong>
            <span className="muted">{costs.status === "critical" ? "выше порога" : costs.status === "warning" ? "в пределах порога" : "в норме"}</span>
          </div>
        </div>
      ) : <p className="muted">Смета по рейсу не задана</p>}
      <h3>Журнал изменений</h3>
      <table><thead><tr><th>Когда</th><th>Кто</th><th>Действие</th><th>Запись</th></tr></thead><tbody>
        {history.map((h) => (
          <tr key={h.id}>
            <td className="muted">{h.created_at.slice(0, 16).replace("T", " ")}</td>
            <td className="muted">{h.actor_email}</td>
            <td>{h.action}</td>
            <td className="muted" title={h.hash}>{h.hash.slice(0, 10)}…</td>
          </tr>
        ))}
        {history.length === 0 && <tr><td colSpan={4} className="muted">Записей нет</td></tr>}
      </tbody></table>
      <h3>Noon reports</h3>
      <table><thead><tr><th>Время</th><th>Скорость, уз</th><th>ROB, т</th></tr></thead><tbody>
        {d.reports.map((r) => <tr key={r.id}><td className="muted">{r.reported_at}</td><td>{r.speed_kn ?? "—"}</td><td>{r.rob_mt ?? "—"}</td></tr>)}
        {d.reports.length === 0 && <tr><td colSpan={3} className="muted">Отчётов пока нет</td></tr>}
      </tbody></table>
    </section>
  );
}