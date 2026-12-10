import { useEffect, useState } from "react";
import { api } from "../api";
interface Vessel { id: string; name: string; imo: string; vessel_type: string; flag_country: string; status: string; }
interface Rob { items: Array<{ tank: string; fuel_type: string; quantity_mt: number; reading_at: string }>; totalMt: number; }
export default function Vessels() {
  const [items, setItems] = useState<Vessel[]>([]);
  const [selected, setSelected] = useState("");
  const [rob, setRob] = useState<Rob | null>(null);
  const [error, setError] = useState("");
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