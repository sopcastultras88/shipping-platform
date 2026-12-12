import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Overview { openIncidents: number; criticalOpen: number; openCapa: number; overdueCapa: number; plannedAudits: number; }
interface Inc { id: string; kind: string; severity: string; status: string; description: string; occurred_at: string; vessel: string; }
interface Audit { id: string; kind: string; title: string; scheduled_on?: string; status: string; findings: number; vessel?: string; }

const KIND: Record<string, string> = { injury: "травма", equipment: "техника", environment: "экология", near_miss: "near-miss", security: "охрана" };
const STATUS: Record<string, string> = { reported: "зарегистрирован", investigating: "расследование", capa: "действия", closed: "закрыт" };

export default function Hse() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [items, setItems] = useState<Inc[]>([]);
  const [audits, setAudits] = useState<Audit[]>([]);
  const [error, setError] = useState("");
  const [vessels, setVessels] = useState<Array<{ id: string; name: string }>>([]);
  const [inc, setInc] = useState({ vesselId: "", kind: "near_miss", severity: "low", description: "", occurredAt: new Date().toISOString().slice(0, 10) });
  const [audit, setAudit] = useState({ kind: "internal", title: "", scheduledOn: "" });

  const load = useCallback(async () => {
    try {
      setOv(await api<Overview>("/api/modules/hse/overview"));
      setItems((await api<{ items: Inc[] }>("/api/modules/hse/incidents")).items);
      setAudits((await api<{ items: Audit[] }>("/api/modules/hse/audits")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api<{ items: Array<{ id: string; name: string }> }>("/api/core/masterdata/vessels")
      .then((d) => { setVessels(d.items); setInc((v) => ({ ...v, vesselId: v.vesselId || d.items[0]?.id || "" })); })
      .catch(() => undefined);
  }, []);

  async function act(path: string, body: unknown) {
    try { await api(path, { method: "POST", body: JSON.stringify(body) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>HSE / ISM</h2>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 180 }} value={inc.vesselId} onChange={(e) => setInc({ ...inc, vesselId: e.target.value })}>
            {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select style={{ maxWidth: 150 }} value={inc.kind} onChange={(e) => setInc({ ...inc, kind: e.target.value })}>
            {Object.keys(KIND).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
          </select>
          <select style={{ maxWidth: 130 }} value={inc.severity} onChange={(e) => setInc({ ...inc, severity: e.target.value })}>
            <option value="low">низкая</option><option value="medium">средняя</option><option value="high">высокая</option><option value="critical">критичная</option>
          </select>
          <input style={{ maxWidth: 300 }} placeholder="Что произошло" value={inc.description} onChange={(e) => setInc({ ...inc, description: e.target.value })} />
          <input style={{ maxWidth: 160 }} type="date" value={inc.occurredAt} onChange={(e) => setInc({ ...inc, occurredAt: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/hse/incidents", { vesselId: inc.vesselId, kind: inc.kind, severity: inc.severity, description: inc.description, occurredAt: inc.occurredAt }); setInc({ ...inc, description: "" }); }}>Зарегистрировать</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {ov && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Открытые инциденты</span><strong style={{ fontSize: 26 }}>{ov.openIncidents}</strong><span className="muted">критических: {ov.criticalOpen}</span></div>
          <div className="card"><span className="muted">CAPA</span><strong style={{ fontSize: 26 }}>{ov.openCapa}</strong><span className="muted">просрочено: {ov.overdueCapa}</span></div>
          <div className="card"><span className="muted">Аудиты</span><strong style={{ fontSize: 26 }}>{ov.plannedAudits}</strong><span className="muted">запланировано</span></div>
        </div>
      )}
      <h3>Инциденты</h3>
      <table><thead><tr><th>Вид</th><th>Важность</th><th>Судно</th><th>Описание</th><th>Статус</th><th></th></tr></thead><tbody>
        {items.map((i) => (
          <tr key={i.id}>
            <td>{KIND[i.kind] ?? i.kind}</td><td><span className="badge">{i.severity}</span></td>
            <td>{i.vessel}</td><td>{i.description}</td><td>{STATUS[i.status] ?? i.status}</td>
            <td className="actions" style={{ margin: 0 }}>
              {(i.status === "reported" || i.status === "investigating") && (
                <button className="chip" onClick={() => { const rc = prompt("Причина (root cause)"); if (rc) act(`/api/modules/hse/incidents/${i.id}/investigate`, { rootCause: rc }); }}>Расследовать</button>
              )}
              {i.status !== "closed" && (
                <button className="chip" onClick={() => { const d = prompt("Корректирующее действие"); if (d) act(`/api/modules/hse/incidents/${i.id}/capa`, { description: d, dueDate: "2027-01-15" }); }}>+ CAPA</button>
              )}
              {i.status === "capa" && <button className="chip" onClick={() => act(`/api/modules/hse/incidents/${i.id}/close`, {})}>Закрыть</button>}
            </td>
          </tr>
        ))}
        {items.length === 0 && <tr><td colSpan={6} className="muted">Инцидентов нет</td></tr>}
      </tbody></table>
      <h3>Аудиты</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 160 }} value={audit.kind} onChange={(e) => setAudit({ ...audit, kind: e.target.value })}>
            <option value="internal">внутренний</option><option value="external">внешний</option><option value="class">класс</option><option value="flag">флаг</option>
          </select>
          <input style={{ maxWidth: 280 }} placeholder="Тема аудита" value={audit.title} onChange={(e) => setAudit({ ...audit, title: e.target.value })} />
          <input style={{ maxWidth: 160 }} type="date" value={audit.scheduledOn} onChange={(e) => setAudit({ ...audit, scheduledOn: e.target.value })} />
          <button className="primary" onClick={async () => { await act("/api/modules/hse/audits", { vesselId: inc.vesselId, kind: audit.kind, title: audit.title, scheduledOn: audit.scheduledOn || undefined }); setAudit({ ...audit, title: "" }); }}>Запланировать аудит</button>
        </div>
      </div>
      <table><thead><tr><th>Вид</th><th>Тема</th><th>Судно</th><th>Дата</th><th>Статус</th><th>Замечаний</th></tr></thead><tbody>
        {audits.map((a) => (
          <tr key={a.id}><td>{a.kind}</td><td>{a.title}</td><td className="muted">{a.vessel ?? "—"}</td>
            <td className="muted">{a.scheduled_on ?? "—"}</td><td>{a.status}</td><td>{a.findings}</td></tr>
        ))}
        {audits.length === 0 && <tr><td colSpan={6} className="muted">Аудитов нет</td></tr>}
      </tbody></table>
    </section>
  );
}