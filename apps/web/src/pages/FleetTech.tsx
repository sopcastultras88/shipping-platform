import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Overview { overdueMaintenance: number; expiringCertificates: number; openWorkOrders: number; openDefects: number; overdueTitles: string[]; }
interface Plan { id: string; title: string; vessel: string; interval_days: number; last_done?: string; next_due?: string; overdue: boolean; daysLeft: number | null; }
interface Wo { id: string; title: string; status: string; vessel: string; due_date?: string; }
interface Cert { id: string; kind: string; number: string; vessel: string; expires_on: string; state: string; daysLeft: number; }

export default function FleetTech() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [wos, setWos] = useState<Wo[]>([]);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [error, setError] = useState("");
  const [vessels, setVessels] = useState<Array<{ id: string; name: string }>>([]);
  const [wo, setWo] = useState({ vesselId: "", title: "", dueDate: "" });
  const [mp, setMp] = useState({ title: "", intervalDays: "90", lastDone: "" });
  const [cert, setCert] = useState({ kind: "class", number: "", expiresOn: "", authority: "" });

  const load = useCallback(async () => {
    try {
      setOv(await api<Overview>("/api/modules/fleet/overview"));
      setPlans((await api<{ items: Plan[] }>("/api/modules/fleet/maintenance-plans")).items);
      setWos((await api<{ items: Wo[] }>("/api/modules/fleet/work-orders")).items);
      setCerts((await api<{ items: Cert[] }>("/api/modules/fleet/certificates")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<{ items: Array<{ id: string; name: string }> }>("/api/core/masterdata/vessels")
      .then((d) => { setVessels(d.items); setWo((w) => ({ ...w, vesselId: w.vesselId || d.items[0]?.id || "" })); })
      .catch(() => undefined);
  }, []);

  async function act(path: string, body: unknown) {
    try { await api(path, { method: "POST", body: JSON.stringify(body) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Техэксплуатация</h2>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 200 }} value={wo.vesselId} onChange={(e) => setWo({ ...wo, vesselId: e.target.value })}>
            {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <input style={{ maxWidth: 280 }} placeholder="Работа по наряду" value={wo.title} onChange={(e) => setWo({ ...wo, title: e.target.value })} />
          <input style={{ maxWidth: 160 }} type="date" value={wo.dueDate} onChange={(e) => setWo({ ...wo, dueDate: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/fleet/work-orders", { vesselId: wo.vesselId, title: wo.title, dueDate: wo.dueDate || undefined }); setWo({ ...wo, title: "" }); }}>Создать наряд</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {ov && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Просрочено ТО</span><strong style={{ fontSize: 26 }}>{ov.overdueMaintenance}</strong><span className="muted">{ov.overdueTitles.join(", ") || "нет"}</span></div>
          <div className="card"><span className="muted">Сертификаты</span><strong style={{ fontSize: 26 }}>{ov.expiringCertificates}</strong><span className="muted">истекают или истекли</span></div>
          <div className="card"><span className="muted">Открытые наряды</span><strong style={{ fontSize: 26 }}>{ov.openWorkOrders}</strong><span className="muted">дефектов: {ov.openDefects}</span></div>
        </div>
      )}
      <h3>Плановое ТО</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 260 }} placeholder="Работа (например, замена масла)" value={mp.title} onChange={(e) => setMp({ ...mp, title: e.target.value })} />
          <input style={{ maxWidth: 120 }} placeholder="Интервал, дней" value={mp.intervalDays} onChange={(e) => setMp({ ...mp, intervalDays: e.target.value })} />
          <input style={{ maxWidth: 160 }} type="date" value={mp.lastDone} onChange={(e) => setMp({ ...mp, lastDone: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/fleet/maintenance-plans", { vesselId: wo.vesselId, title: mp.title, intervalDays: Number(mp.intervalDays), lastDone: mp.lastDone || undefined }); setMp({ ...mp, title: "" }); }}>Добавить план</button>
        </div>
      </div>
      <table><thead><tr><th>Работа</th><th>Судно</th><th>Каждые, дней</th><th>Следующее</th><th></th></tr></thead><tbody>
        {plans.map((p) => (
          <tr key={p.id}>
            <td><strong>{p.title}</strong></td><td>{p.vessel}</td><td>{p.interval_days}</td>
            <td className={p.overdue ? "error" : "muted"}>{p.next_due ?? "—"}{p.daysLeft !== null ? " (" + p.daysLeft + " дн.)" : ""}</td>
            <td><button className="chip" onClick={() => act(`/api/modules/fleet/maintenance-plans/${p.id}/complete`, { doneOn: new Date().toISOString().slice(0, 10) })}>Выполнено</button></td>
          </tr>
        ))}
        {plans.length === 0 && <tr><td colSpan={5} className="muted">Планов нет</td></tr>}
      </tbody></table>
      <h3>Наряды</h3>
      <table><thead><tr><th>Работа</th><th>Судно</th><th>Статус</th><th>Срок</th><th></th></tr></thead><tbody>
        {wos.map((w) => (
          <tr key={w.id}>
            <td>{w.title}</td><td>{w.vessel}</td><td><span className="badge">{w.status}</span></td><td className="muted">{w.due_date ?? "—"}</td>
            <td className="actions" style={{ margin: 0 }}>
              {w.status === "open" && <button className="chip" onClick={() => act(`/api/modules/fleet/work-orders/${w.id}/status`, { status: "in_progress" })}>В работу</button>}
              {w.status === "in_progress" && <button className="chip" onClick={() => act(`/api/modules/fleet/work-orders/${w.id}/status`, { status: "done" })}>Закрыть</button>}
            </td>
          </tr>
        ))}
        {wos.length === 0 && <tr><td colSpan={5} className="muted">Нарядов нет</td></tr>}
      </tbody></table>
      <h3>Сертификаты</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 160 }} value={cert.kind} onChange={(e) => setCert({ ...cert, kind: e.target.value })}>
            <option value="class">класс</option><option value="safety">безопасность</option><option value="pollution">экология</option><option value="tonnage">тоннаж</option><option value="other">прочее</option>
          </select>
          <input style={{ maxWidth: 180 }} placeholder="Номер" value={cert.number} onChange={(e) => setCert({ ...cert, number: e.target.value })} />
          <input style={{ maxWidth: 160 }} type="date" value={cert.expiresOn} onChange={(e) => setCert({ ...cert, expiresOn: e.target.value })} />
          <input style={{ maxWidth: 180 }} placeholder="Кем выдан" value={cert.authority} onChange={(e) => setCert({ ...cert, authority: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/fleet/certificates", { vesselId: wo.vesselId, kind: cert.kind, number: cert.number, expiresOn: cert.expiresOn, authority: cert.authority || undefined }); setCert({ ...cert, number: "" }); }}>Добавить сертификат</button>
        </div>
      </div>
      <table><thead><tr><th>Тип</th><th>Номер</th><th>Судно</th><th>Действует до</th><th>Осталось</th></tr></thead><tbody>
        {certs.map((c) => (
          <tr key={c.id}>
            <td>{c.kind}</td><td>{c.number}</td><td>{c.vessel}</td>
            <td className={c.state === "ok" ? "muted" : "error"}>{c.expires_on}</td><td>{c.daysLeft} дн.</td>
          </tr>
        ))}
        {certs.length === 0 && <tr><td colSpan={5} className="muted">Сертификатов нет</td></tr>}
      </tbody></table>
    </section>
  );
}