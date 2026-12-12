import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Seafarer { id: string; full_name: string; rank: string; nationality?: string; status: string; }
interface Doc { id: string; kind: string; number: string; expires_on: string; full_name: string; rank: string; state: string; }
interface Rotation { id: string; position?: string; sign_on: string; sign_off: string; status: string; full_name: string; vessel: string; }

const DOC: Record<string, string> = { passport: "паспорт", medical: "медосмотр", visa: "виза", stcw: "STCW", certificate: "сертификат" };
const ROT: Record<string, string> = { planned: "план", active: "на борту", completed: "завершена", cancelled: "отменена" };

export default function Crew() {
  const [people, setPeople] = useState<Seafarer[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [rotations, setRotations] = useState<Rotation[]>([]);
  const [error, setError] = useState("");
  const [man, setMan] = useState({ fullName: "", rank: "", nationality: "" });
  const [vessels, setVessels] = useState<Array<{ id: string; name: string }>>([]);
  const [rot, setRot] = useState({ seafarerId: "", vesselId: "", signOn: "", signOff: "" });
  useEffect(() => {
    api<{ items: Array<{ id: string; name: string }> }>("/api/core/masterdata/vessels")
      .then((d) => { setVessels(d.items); setRot((r) => ({ ...r, vesselId: r.vesselId || d.items[0]?.id || "" })); })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    try {
      setPeople((await api<{ items: Seafarer[] }>("/api/modules/crew/seafarers")).items);
      setDocs((await api<{ items: Doc[] }>("/api/modules/crew/expiring")).items);
      setRotations((await api<{ items: Rotation[] }>("/api/modules/crew/rotations")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function act(path: string, body: unknown) {
    try { await api(path, { method: "POST", body: JSON.stringify(body) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Экипаж</h2>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 240 }} placeholder="Фамилия и имя" value={man.fullName} onChange={(e) => setMan({ ...man, fullName: e.target.value })} />
          <input style={{ maxWidth: 200 }} placeholder="Должность" value={man.rank} onChange={(e) => setMan({ ...man, rank: e.target.value })} />
          <input style={{ maxWidth: 160 }} placeholder="Гражданство" value={man.nationality} onChange={(e) => setMan({ ...man, nationality: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/crew/seafarers", { fullName: man.fullName, rank: man.rank, nationality: man.nationality || undefined }); setMan({ fullName: "", rank: "", nationality: "" }); }}>Добавить моряка</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <h3>Моряки</h3>
      <table><thead><tr><th>Имя</th><th>Должность</th><th>Гражданство</th><th>Статус</th></tr></thead><tbody>
        {people.map((p) => (
          <tr key={p.id}><td><strong>{p.full_name}</strong></td><td>{p.rank}</td><td>{p.nationality ?? "—"}</td><td><span className="badge">{p.status}</span></td></tr>
        ))}
        {people.length === 0 && <tr><td colSpan={4} className="muted">Нет данных</td></tr>}
      </tbody></table>
      <h3>Документы с истекающим сроком</h3>
      <table><thead><tr><th>Моряк</th><th>Документ</th><th>Номер</th><th>Действует до</th><th>Состояние</th></tr></thead><tbody>
        {docs.map((d) => (
          <tr key={d.id}><td>{d.full_name}</td><td>{DOC[d.kind] ?? d.kind}</td><td className="muted">{d.number}</td>
            <td className={d.state === "expired" ? "error" : ""}>{d.expires_on}</td><td>{d.state === "expired" ? "истёк" : "истекает"}</td></tr>
        ))}
        {docs.length === 0 && <tr><td colSpan={5} className="muted">Проблемных документов нет</td></tr>}
      </tbody></table>
      <h3>Ротации</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 220 }} value={rot.seafarerId} onChange={(e) => setRot({ ...rot, seafarerId: e.target.value })}>
            <option value="">— моряк —</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.rank}</option>)}
          </select>
          <select style={{ maxWidth: 200 }} value={rot.vesselId} onChange={(e) => setRot({ ...rot, vesselId: e.target.value })}>
            {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <input style={{ maxWidth: 150 }} type="date" value={rot.signOn} onChange={(e) => setRot({ ...rot, signOn: e.target.value })} />
          <input style={{ maxWidth: 150 }} type="date" value={rot.signOff} onChange={(e) => setRot({ ...rot, signOff: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/crew/rotations", { seafarerId: rot.seafarerId, vesselId: rot.vesselId, signOn: rot.signOn, signOff: rot.signOff }); setRot({ ...rot, signOn: "", signOff: "" }); }}>Запланировать ротацию</button>
        </div>
      </div>
      <table><thead><tr><th>Моряк</th><th>Судно</th><th>Период</th><th>Статус</th><th></th></tr></thead><tbody>
        {rotations.map((r) => (
          <tr key={r.id}>
            <td>{r.full_name}</td><td>{r.vessel}</td>
            <td className="muted">{r.sign_on} → {r.sign_off}</td><td><span className="badge">{ROT[r.status] ?? r.status}</span></td>
            <td className="actions" style={{ margin: 0 }}>
              {r.status === "planned" && <button className="chip" onClick={() => act(`/api/modules/crew/rotations/${r.id}/status`, { status: "active" })}>На борт</button>}
              {r.status === "active" && <button className="chip" onClick={() => act(`/api/modules/crew/rotations/${r.id}/status`, { status: "completed" })}>Списать</button>}
            </td>
          </tr>
        ))}
        {rotations.length === 0 && <tr><td colSpan={5} className="muted">Ротаций нет</td></tr>}
      </tbody></table>
    </section>
  );
}