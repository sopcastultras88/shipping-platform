import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Voyage { id: string; number: string; vessel_id: string; vessel: string; }
interface Vessel { id: string; name: string; }
interface Consumption { id: string; day: string; fuel_type: string; quantity_mt: string; }
interface Rob { id: string; tank: string; fuel_type: string; quantity_mt: string; reading_at: string; }
interface Plan { id: string; planned_mt: string; status: string; }

const FUELS = ["VLSFO", "HFO", "MGO", "LSMGO"];
const today = () => new Date().toISOString().slice(0, 10);

export default function Fuel() {
  const [voyages, setVoyages] = useState<Voyage[]>([]);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [consumption, setConsumption] = useState<Consumption[]>([]);
  const [rob, setRob] = useState<Rob[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState("");
  const [c, setC] = useState({ voyageId: "", fuelType: "VLSFO", day: today(), quantityMt: "24" });
  const [r, setR] = useState({ vesselId: "", tank: "No.1", fuelType: "VLSFO", quantityMt: "100" });
  const [b, setB] = useState({ voyageId: "", plannedMt: "80" });

  const load = useCallback(async () => {
    try {
      const v = await api<{ items: Voyage[] }>("/api/modules/voyage-ops/voyages");
      setVoyages(v.items);
      const vs = await api<{ items: Vessel[] }>("/api/core/masterdata/vessels");
      setVessels(vs.items);
      setConsumption((await api<{ items: Consumption[] }>("/api/modules/fuel-ops/consumption")).items);
      setPlans((await api<{ items: Plan[] }>("/api/modules/fuel-ops/bunker-plans")).items);
      setError("");
      setC((x) => ({ ...x, voyageId: x.voyageId || v.items[0]?.id || "" }));
      setB((x) => ({ ...x, voyageId: x.voyageId || v.items[0]?.id || "" }));
      setR((x) => ({ ...x, vesselId: x.vesselId || vs.items[0]?.id || "" }));
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addConsumption() {
    const voyage = voyages.find((v) => v.id === c.voyageId);
    if (!voyage) { setError("Выберите рейс"); return; }
    try {
      await api("/api/modules/fuel-ops/consumption", { method: "POST", body: JSON.stringify({ voyageId: c.voyageId, vesselId: voyage.vessel_id, day: c.day, fuelType: c.fuelType, quantityMt: Number(c.quantityMt) }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function addRob() {
    try {
      await api("/api/modules/fuel-ops/rob", { method: "POST", body: JSON.stringify({ vesselId: r.vesselId, tank: r.tank, fuelType: r.fuelType, quantityMt: Number(r.quantityMt) }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function addPlan() {
    const voyage = voyages.find((v) => v.id === b.voyageId);
    if (!voyage) { setError("Выберите рейс"); return; }
    try {
      await api("/api/modules/fuel-ops/bunker-plans", { method: "POST", body: JSON.stringify({ voyageId: b.voyageId, vesselId: voyage.vessel_id, plannedMt: Number(b.plannedMt) }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Топливо</h2>
      {error && <p className="error">{error}</p>}
      <h3>Суточный расход</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 220 }} value={c.voyageId} onChange={(e) => setC({ ...c, voyageId: e.target.value })}>
            {voyages.map((v) => <option key={v.id} value={v.id}>{v.number} · {v.vessel}</option>)}
          </select>
          <select style={{ maxWidth: 120 }} value={c.fuelType} onChange={(e) => setC({ ...c, fuelType: e.target.value })}>
            {FUELS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <input style={{ maxWidth: 160 }} type="date" value={c.day} onChange={(e) => setC({ ...c, day: e.target.value })} />
          <input style={{ maxWidth: 110 }} placeholder="тонн" value={c.quantityMt} onChange={(e) => setC({ ...c, quantityMt: e.target.value })} />
          <button className="primary" onClick={addConsumption}>Внести расход</button>
        </div>
      </div>
      <table><thead><tr><th>День</th><th>Топливо</th><th>Количество, т</th></tr></thead><tbody>
        {consumption.map((x) => <tr key={x.id}><td className="muted">{x.day}</td><td>{x.fuel_type}</td><td>{x.quantity_mt}</td></tr>)}
        {consumption.length === 0 && <tr><td colSpan={3} className="muted">Записей нет</td></tr>}
      </tbody></table>
      <h3>Замер остатка на борту</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 200 }} value={r.vesselId} onChange={(e) => setR({ ...r, vesselId: e.target.value })}>
            {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <input style={{ maxWidth: 130 }} placeholder="Танк" value={r.tank} onChange={(e) => setR({ ...r, tank: e.target.value })} />
          <select style={{ maxWidth: 120 }} value={r.fuelType} onChange={(e) => setR({ ...r, fuelType: e.target.value })}>
            {FUELS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <input style={{ maxWidth: 110 }} placeholder="тонн" value={r.quantityMt} onChange={(e) => setR({ ...r, quantityMt: e.target.value })} />
          <button className="primary" onClick={addRob}>Записать замер</button>
        </div>
      </div>
      <table><thead><tr><th>Судно</th><th>Танк</th><th>Топливо</th><th>Количество, т</th><th>Замер</th></tr></thead><tbody>
        {rob.map((x) => <tr key={x.id}><td>{vessels.find((v) => v.id === r.vesselId)?.name ?? "—"}</td><td>{x.tank}</td><td>{x.fuel_type}</td><td>{x.quantity_mt}</td><td className="muted">{x.reading_at}</td></tr>)}
        {rob.length === 0 && <tr><td colSpan={5} className="muted">Замеров нет</td></tr>}
      </tbody></table>
      <h3>План бункеровки</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 220 }} value={b.voyageId} onChange={(e) => setB({ ...b, voyageId: e.target.value })}>
            {voyages.map((v) => <option key={v.id} value={v.id}>{v.number} · {v.vessel}</option>)}
          </select>
          <input style={{ maxWidth: 130 }} placeholder="тонн" value={b.plannedMt} onChange={(e) => setB({ ...b, plannedMt: e.target.value })} />
          <button className="primary" onClick={addPlan}>Запланировать</button>
        </div>
      </div>
      <table><thead><tr><th>План, т</th><th>Статус</th></tr></thead><tbody>
        {plans.map((x) => <tr key={x.id}><td>{x.planned_mt}</td><td><span className="badge">{x.status}</span></td></tr>)}
        {plans.length === 0 && <tr><td colSpan={2} className="muted">Планов нет</td></tr>}
      </tbody></table>
    </section>
  );
}