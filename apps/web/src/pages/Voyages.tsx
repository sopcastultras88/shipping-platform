import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
interface Row { id: string; number: string; status: string; vessel: string; planned_start?: string; legsTotal: number; }
const STATUS: Record<string,string> = { planned: "план", in_progress: "в работе", completed: "завершён", cancelled: "отменён" };
export default function Voyages({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setRows((await api<{ items: Row[] }>("/api/modules/voyage-ops/voyages")).items); setError(""); }
    catch (e) { setError(String(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);
  return (
    <section>
      <div className="row between">
        <div className="row between"><h2>Рейсы</h2><button className="primary" onClick={() => (location.hash = "/voyages/new")}>Новый рейс</button></div>
        <div className="filters">
          {["all","planned","in_progress","completed"].map((s) => (
            <button key={s} className={filter === s ? "chip on" : "chip"} onClick={() => setFilter(s)}>{s === "all" ? "все" : STATUS[s]}</button>
          ))}
          <button className="chip" onClick={load}>обновить</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <table><thead><tr><th>Номер</th><th>Судно</th><th>Статус</th><th>План</th><th>Ног</th></tr></thead><tbody>
        {visible.map((r) => (
          <tr key={r.id} className="clickable" onClick={() => onOpen(r.id)}>
            <td><strong>{r.number}</strong></td><td>{r.vessel}</td>
            <td><span className={"badge " + r.status}>{STATUS[r.status] ?? r.status}</span></td>
            <td className="muted">{r.planned_start ?? "—"}</td><td>{r.legsTotal}</td>
          </tr>
        ))}
        {visible.length === 0 && <tr><td colSpan={5} className="muted">Нет рейсов</td></tr>}
      </tbody></table>
    </section>
  );
}