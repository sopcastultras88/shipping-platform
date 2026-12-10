import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Berth { id: string; code: string; name: string; length_m: string; max_draft_m: string; specialization: string; status: string; port: string; }
interface Call { id: string; arrived_at: string; departed_at?: string; status: string; berth: string; vessel: string; stayHours: number | null; }
interface Op { id: string; direction: string; cargo: string; quantity: string; unit_code: string; started_at: string; ended_at?: string; ratePerHour: number | null; }
interface Summary { berths: number; calls: number; activeCalls: number; avgStayHours: number; throughput: number; }
interface Vessel { id: string; name: string; }

export default function Port() {
  const [berths, setBerths] = useState<Berth[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [ops, setOps] = useState<Op[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [error, setError] = useState("");
  const [selectedCall, setSelectedCall] = useState<string>("");
  const [opForm, setOpForm] = useState({ direction: "discharge", cargo: "Пшеница", quantity: "1000" });

  const load = useCallback(async () => {
    try {
      setBerths((await api<{ items: Berth[] }>("/api/modules/port/berths")).items);
      setCalls((await api<{ items: Call[] }>("/api/modules/port/calls")).items);
      setOps((await api<{ items: Op[] }>("/api/modules/port/operations")).items);
      setSummary(await api<Summary>("/api/modules/port/summary"));
      setError("");
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => {
    load();
    api<{ items: Vessel[] }>("/api/core/masterdata/vessels").then((d) => setVessels(d.items)).catch(() => undefined);
  }, [load]);

  async function newCall() {
    const berthId = berths[0]?.id;
    const vesselId = vessels[0]?.id;
    if (!berthId || !vesselId) { setError("Нужны причал и судно"); return; }
    try {
      await api("/api/modules/port/calls", { method: "POST", body: JSON.stringify({ berthId, vesselId, arrivedAt: new Date().toISOString() }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function depart(id: string) {
    try { await api(`/api/modules/port/calls/${id}/depart`, { method: "POST", body: JSON.stringify({}) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  async function addOp() {
    if (!selectedCall) { setError("Выберите судозаход"); return; }
    try {
      await api("/api/modules/port/operations", { method: "POST", body: JSON.stringify({ callId: selectedCall, direction: opForm.direction, cargo: opForm.cargo, quantity: Number(opForm.quantity), unitCode: "MT", startedAt: new Date(Date.now() - 3600000).toISOString(), endedAt: new Date().toISOString() }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Порт и терминал</h2>
      {error && <p className="error">{error}</p>}
      {summary && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Причалы</span><strong style={{ fontSize: 24 }}>{summary.berths}</strong></div>
          <div className="card"><span className="muted">Судозаходы</span><strong style={{ fontSize: 24 }}>{summary.calls}</strong><span className="muted">на причале: {summary.activeCalls}</span></div>
          <div className="card"><span className="muted">Средняя стоянка</span><strong style={{ fontSize: 24 }}>{summary.avgStayHours} ч</strong></div>
          <div className="card"><span className="muted">Грузооборот</span><strong style={{ fontSize: 24 }}>{summary.throughput}</strong></div>
        </div>
      )}
      <h3>Причалы</h3>
      <table><thead><tr><th>Код</th><th>Название</th><th>Длина, м</th><th>Осадка, м</th><th>Специализация</th><th>Статус</th></tr></thead><tbody>
        {berths.map((x) => (
          <tr key={x.id}><td><strong>{x.code}</strong></td><td>{x.name}</td><td>{x.length_m}</td><td>{x.max_draft_m}</td><td>{x.specialization}</td><td><span className="badge">{x.status}</span></td></tr>
        ))}
      </tbody></table>
      <h3>Судозаходы</h3>
      <div className="row" style={{ marginBottom: 8 }}><button className="primary" onClick={newCall}>Новый судозаход</button></div>
      <table><thead><tr><th>Судно</th><th>Причал</th><th>Прибытие</th><th>Отход</th><th>Стоянка, ч</th><th>Статус</th><th></th></tr></thead><tbody>
        {calls.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => setSelectedCall(c.id)}>
            <td>{c.vessel}</td><td>{c.berth}</td><td className="muted">{c.arrived_at}</td><td className="muted">{c.departed_at ?? "—"}</td>
            <td>{c.stayHours ?? "—"}</td><td><span className="badge">{c.status}</span></td>
            <td>{!c.departed_at && <button className="chip" onClick={(e) => { e.stopPropagation(); depart(c.id); }}>Отход</button>}</td>
          </tr>
        ))}
        {calls.length === 0 && <tr><td colSpan={7} className="muted">Заходов нет</td></tr>}
      </tbody></table>
      <h3>Грузовые операции</h3>
      <div className="row" style={{ marginBottom: 8, flexWrap: "wrap" }}>
        <select style={{ maxWidth: 140 }} value={opForm.direction} onChange={(e) => setOpForm({ ...opForm, direction: e.target.value })}>
          <option value="discharge">выгрузка</option><option value="load">погрузка</option>
        </select>
        <input style={{ maxWidth: 180 }} value={opForm.cargo} onChange={(e) => setOpForm({ ...opForm, cargo: e.target.value })} />
        <input style={{ maxWidth: 110 }} value={opForm.quantity} onChange={(e) => setOpForm({ ...opForm, quantity: e.target.value })} />
        <button className="chip" onClick={addOp}>Добавить к выбранному заходу</button>
      </div>
      <table><thead><tr><th>Направление</th><th>Груз</th><th>Количество</th><th>Начало</th><th>Темп</th></tr></thead><tbody>
        {ops.map((o) => (
          <tr key={o.id}><td>{o.direction === "load" ? "погрузка" : "выгрузка"}</td><td>{o.cargo}</td>
            <td>{o.quantity} {o.unit_code}</td><td className="muted">{o.started_at}</td><td>{o.ratePerHour ?? "—"}</td></tr>
        ))}
        {ops.length === 0 && <tr><td colSpan={5} className="muted">Операций нет</td></tr>}
      </tbody></table>
    </section>
  );
}