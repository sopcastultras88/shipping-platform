import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Voyage { id: string; number: string; vessel: string; status: string; }
interface Pnl { days: number | null; revenue: number; costs: number; margin: number; tce: number | null; byCategory: Record<string, number>; }
interface Cost { id: string; category: string; amount: string; currency: string; status: string; note?: string; }
interface Invoice { id: string; number: string; direction: string; amount: string; currency: string; status: string; outstanding: number; }

const CAT: Record<string, string> = { fuel: "топливо", port: "портовые", agency: "агентские", charter: "фрахт", crew: "экипаж", other: "прочее" };

export default function Finance() {
  const [voyages, setVoyages] = useState<Voyage[]>([]);
  const [vid, setVid] = useState("");
  const [pnl, setPnl] = useState<Pnl | null>(null);
  const [costs, setCosts] = useState<Cost[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState("");
  const [costForm, setCostForm] = useState({ category: "port", amount: "1000", currency: "USD" });

  useEffect(() => {
    api<{ items: Voyage[] }>("/api/modules/voyage-ops/voyages")
      .then((d) => { setVoyages(d.items); setVid(d.items[0]?.id ?? ""); })
      .catch((e) => setError(String(e)));
  }, []);

  const load = useCallback(async () => {
    if (!vid) return;
    try {
      setPnl(await api<Pnl>("/api/modules/finance/voyages/" + vid + "/pnl"));
      setCosts((await api<{ items: Cost[] }>("/api/modules/finance/costs?voyageId=" + vid)).items);
      setInvoices((await api<{ items: Invoice[] }>("/api/modules/finance/invoices?voyageId=" + vid)).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, [vid]);

  useEffect(() => { load(); }, [load]);

  async function addCost() {
    try {
      await api("/api/modules/finance/costs", { method: "POST", body: JSON.stringify({ voyageId: vid, category: costForm.category, amount: Number(costForm.amount), currency: costForm.currency }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function approve(id: string) {
    try { await api(`/api/modules/finance/costs/${id}/approve`, { method: "POST" }); await load(); }
    catch (e) { setError(String(e)); }
  }

  async function pay(id: string) {
    try { await api(`/api/modules/finance/invoices/${id}/pay`, { method: "POST", body: JSON.stringify({ amount: 1000 }) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <div className="row between">
        <h2>Финансы</h2>
        <select style={{ maxWidth: 260 }} value={vid} onChange={(e) => setVid(e.target.value)}>
          {voyages.map((v) => <option key={v.id} value={v.id}>{v.number} · {v.vessel}</option>)}
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {pnl && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Доход</span><strong style={{ fontSize: 24 }}>{pnl.revenue}</strong></div>
          <div className="card"><span className="muted">Затраты</span><strong style={{ fontSize: 24 }}>{pnl.costs}</strong></div>
          <div className="card"><span className="muted">Маржа</span><strong style={{ fontSize: 24 }}>{pnl.margin}</strong></div>
          <div className="card"><span className="muted">TCE</span><strong style={{ fontSize: 24 }}>{pnl.tce ?? "—"}</strong><span className="muted">{pnl.days ? pnl.days + " дней" : "нет дат рейса"}</span></div>
        </div>
      )}
      <h3>Затраты</h3>
      <div className="row" style={{ marginBottom: 8 }}>
        <select style={{ maxWidth: 160 }} value={costForm.category} onChange={(e) => setCostForm({ ...costForm, category: e.target.value })}>
          {Object.keys(CAT).map((c) => <option key={c} value={c}>{CAT[c]}</option>)}
        </select>
        <input style={{ maxWidth: 120 }} value={costForm.amount} onChange={(e) => setCostForm({ ...costForm, amount: e.target.value })} />
        <button className="primary" onClick={addCost}>Добавить</button>
      </div>
      <table><thead><tr><th>Категория</th><th>Сумма</th><th>Статус</th><th></th></tr></thead><tbody>
        {costs.map((c) => (
          <tr key={c.id}><td>{CAT[c.category] ?? c.category}</td><td>{c.amount} {c.currency}</td><td><span className="badge">{c.status}</span></td>
            <td>{c.status === "draft" && <button className="chip" onClick={() => approve(c.id)}>Утвердить</button>}</td></tr>
        ))}
        {costs.length === 0 && <tr><td colSpan={4} className="muted">Затрат нет</td></tr>}
      </tbody></table>
      <h3>Счета</h3>
      <table><thead><tr><th>Номер</th><th>Тип</th><th>Сумма</th><th>Остаток</th><th>Статус</th><th></th></tr></thead><tbody>
        {invoices.map((i) => (
          <tr key={i.id}><td>{i.number}</td><td>{i.direction === "AR" ? "к получению" : "к оплате"}</td>
            <td>{i.amount} {i.currency}</td><td>{i.outstanding}</td><td><span className="badge">{i.status}</span></td>
            <td>{i.status !== "paid" && <button className="chip" onClick={() => pay(i.id)}>Оплатить 1000</button>}</td></tr>
        ))}
        {invoices.length === 0 && <tr><td colSpan={6} className="muted">Счетов нет</td></tr>}
      </tbody></table>
    </section>
  );
}