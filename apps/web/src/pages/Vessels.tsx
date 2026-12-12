import { useEffect, useState } from "react";
import { api } from "../api";
interface Vessel { id: string; name: string; imo: string; vessel_type: string; flag_country: string; status: string; }
interface Rob { items: Array<{ tank: string; fuel_type: string; quantity_mt: number; reading_at: string }>; totalMt: number; }
export default function Vessels() {
  const [items, setItems] = useState<Vessel[]>([]);
  const [selected, setSelected] = useState("");
  const [rob, setRob] = useState<Rob | null>(null);
  const [error, setError] = useState("");
  const [nv, setNv] = useState({ name: "", imo: "", flagCountry: "", vesselType: "bulk", deadweight: "" });
  async function createVessel() {
    try {
      await api("/api/core/masterdata/vessels", { method: "POST", body: JSON.stringify({ name: nv.name, imo: nv.imo, flagCountry: nv.flagCountry, vesselType: nv.vesselType, deadweight: nv.deadweight ? Number(nv.deadweight) : undefined }) });
      setNv({ name: "", imo: "", flagCountry: "", vesselType: "bulk", deadweight: "" });
      const d = await api<{ items: Vessel[] }>("/api/core/masterdata/vessels");
      setItems(d.items);
    } catch (e) { setError(String(e)); }
  }
  useEffect(() => {
    api<{ items: Vessel[] }>("/api/core/masterdata/vessels")
      .then((d) => { setItems(d.items); if (d.items.length) setSelected(d.items[0].id); })
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    if (!selected) return;
    api<Rob>("/api/modules/fuel-ops/rob?vesselId=" + selected).then(setRob).catch(() => setRob(null));
  }, [selected]);
  return (
    <section>
      <h2>Флот</h2>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 220 }} placeholder="Название судна" value={nv.name} onChange={(e) => setNv({ ...nv, name: e.target.value })} />
          <input style={{ maxWidth: 120 }} placeholder="IMO" value={nv.imo} onChange={(e) => setNv({ ...nv, imo: e.target.value })} />
          <input style={{ maxWidth: 120 }} placeholder="Флаг" value={nv.flagCountry} onChange={(e) => setNv({ ...nv, flagCountry: e.target.value })} />
          <select style={{ maxWidth: 150 }} value={nv.vesselType} onChange={(e) => setNv({ ...nv, vesselType: e.target.value })}>
            <option value="bulk">балкер</option><option value="tanker">танкер</option><option value="container">контейнеровоз</option><option value="general">генеральный</option><option value="river">речное</option>
          </select>
          <input style={{ maxWidth: 130 }} placeholder="Дедвейт" value={nv.deadweight} onChange={(e) => setNv({ ...nv, deadweight: e.target.value })} />
          <button className="primary" onClick={createVessel}>Добавить судно</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <table><thead><tr><th>Судно</th><th>IMO</th><th>Тип</th><th>Флаг</th><th>Статус</th></tr></thead><tbody>
        {items.map((v) => (
          <tr key={v.id} className="clickable" onClick={() => setSelected(v.id)}>
            <td><strong>{v.name}</strong></td><td>{v.imo}</td><td>{v.vessel_type}</td><td>{v.flag_country}</td>
            <td><span className="badge">{v.status}</span></td>
          </tr>
        ))}
      </tbody></table>
      <h3>Остаток топлива на борту</h3>
      {rob ? (
        <>
          <p className="muted">Всего: <strong>{rob.totalMt} т</strong></p>
          <table><thead><tr><th>Танк</th><th>Топливо</th><th>Количество, т</th><th>Замер</th></tr></thead><tbody>
            {rob.items.map((r) => <tr key={r.tank}><td>{r.tank}</td><td>{r.fuel_type}</td><td>{r.quantity_mt}</td><td className="muted">{r.reading_at}</td></tr>)}
            {rob.items.length === 0 && <tr><td colSpan={4} className="muted">Замеров нет</td></tr>}
          </tbody></table>
        </>
      ) : <p className="muted">Нет данных</p>}
    </section>
  );
}