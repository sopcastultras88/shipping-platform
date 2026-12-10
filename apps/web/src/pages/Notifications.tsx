import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Alert { id: string; rule_code: string; title: string; body?: string; severity: string; due_on?: string; status: string; entity_type: string; handled_by?: string; }
interface Summary { info: number; warning: number; critical: number; total: number; }
interface Rule { code: string; title: string; source: string; threshold_days: number; enabled: boolean; }

const SEVERITY: Record<string, string> = { critical: "критично", warning: "внимание", info: "к сведению" };
const STATUS: Record<string, string> = { open: "открыто", ack: "принято в работу", closed: "закрыто" };

export default function Notifications() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [status, setStatus] = useState("open");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setAlerts((await api<{ items: Alert[] }>("/api/modules/notify/alerts?status=" + status)).items);
      setSummary(await api<Summary>("/api/modules/notify/summary"));
      setRules((await api<{ items: Rule[] }>("/api/modules/notify/rules")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  async function rescan() {
    try { await api("/api/modules/notify/scan", { method: "POST" }); await load(); }
    catch (e) { setError(String(e)); }
  }

  async function act(id: string, action: string) {
    try { await api(`/api/modules/notify/alerts/${id}/${action}`, { method: "POST" }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Уведомления</h2>
      {error && <p className="error">{error}</p>}
      {summary && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Критичных</span><strong style={{ fontSize: 24 }} className="error">{summary.critical}</strong></div>
          <div className="card"><span className="muted">Внимание</span><strong style={{ fontSize: 24 }}>{summary.warning}</strong></div>
          <div className="card"><span className="muted">К сведению</span><strong style={{ fontSize: 24 }}>{summary.info}</strong></div>
          <div className="card"><span className="muted">Всего открытых</span><strong style={{ fontSize: 24 }}>{summary.total}</strong></div>
        </div>
      )}
      <div className="row" style={{ margin: "12px 0", flexWrap: "wrap" }}>
        <select style={{ maxWidth: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">открытые</option>
          <option value="ack">в работе</option>
          <option value="closed">закрытые</option>
          <option value="all">все</option>
        </select>
        <button className="primary" onClick={rescan}>Пересканировать</button>
      </div>
      <table><thead><tr><th>Важность</th><th>Правило</th><th>Что</th><th>Срок</th><th>Статус</th><th></th></tr></thead><tbody>
        {alerts.map((a) => (
          <tr key={a.id}>
            <td><span className={"badge" + (a.severity === "critical" ? " danger" : "")}>{SEVERITY[a.severity] ?? a.severity}</span></td>
            <td className="muted">{a.rule_code}</td>
            <td>{a.title}</td>
            <td className={a.severity === "critical" ? "error" : "muted"}>{a.due_on ?? "—"}</td>
            <td><span className="badge">{STATUS[a.status] ?? a.status}</span></td>
            <td>
              {a.status === "open" && <button className="chip" onClick={() => act(a.id, "ack")}>В работу</button>}
              {a.status !== "closed" && <button className="chip" onClick={() => act(a.id, "close")}>Закрыть</button>}
            </td>
          </tr>
        ))}
        {alerts.length === 0 && <tr><td colSpan={6} className="muted">Уведомлений нет</td></tr>}
      </tbody></table>
      <h3>Правила</h3>
      <table><thead><tr><th>Код</th><th>Правило</th><th>Источник</th><th>Порог, дней</th></tr></thead><tbody>
        {rules.map((r) => (
          <tr key={r.code}><td className="muted">{r.code}</td><td>{r.title}</td><td className="muted">{r.source}</td><td>{r.threshold_days}</td></tr>
        ))}
      </tbody></table>
    </section>
  );
}