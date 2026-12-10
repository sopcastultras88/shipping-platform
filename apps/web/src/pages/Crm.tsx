import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Contract { id: string; number: string; kind: string; valid_from: string; valid_to?: string; currency: string; rate?: string; status: string; counterparty: string; active: boolean; }
interface Quote { id: string; description: string; amount: string; currency: string; valid_until?: string; status: string; counterparty: string; expired?: boolean; }
interface Overview { activeContracts: number; expiringContracts: number; openQuotes: number; expiredQuotes: number; }
interface Counterparty { id: string; name: string; kind: string; country?: string; }

const KIND: Record<string, string> = { freight: "фрахт", hire: "аренда", service: "услуги", agency: "агентский" };
const STATUS: Record<string, string> = { draft: "черновик", sent: "отправлено", accepted: "принято", rejected: "отклонено", expired: "истекло", active: "действует", terminated: "расторгнут" };

export default function Crm() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [clients, setClients] = useState<Counterparty[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ number: "FR-2026-", kind: "freight", validFrom: new Date().toISOString().slice(0, 10), validTo: "", rate: "" });
  const [quoteForm, setQuoteForm] = useState({ description: "", amount: "" });

  const load = useCallback(async () => {
    try {
      setContracts((await api<{ items: Contract[] }>("/api/modules/crm/contracts")).items);
      setQuotes((await api<{ items: Quote[] }>("/api/modules/crm/quotes")).items);
      setOverview(await api<Overview>("/api/modules/crm/overview"));
      setError("");
    } catch (e) { setError(String(e)); }
  }, []);

  useEffect(() => {
    load();
    api<{ items: Counterparty[] }>("/api/core/masterdata/counterparties").then((d) => setClients(d.items)).catch(() => undefined);
  }, [load]);

  async function createContract() {
    const client = clients[0];
    if (!client) { setError("Нет контрагентов"); return; }
    try {
      await api("/api/modules/crm/contracts", { method: "POST", body: JSON.stringify({ counterpartyId: client.id, number: form.number, kind: form.kind, validFrom: form.validFrom, validTo: form.validTo || undefined, currency: "USD", rate: form.rate ? Number(form.rate) : undefined }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function createQuote() {
    const client = clients[0];
    if (!client || !quoteForm.description) { setError("Нужны контрагент и описание"); return; }
    try {
      await api("/api/modules/crm/quotes", { method: "POST", body: JSON.stringify({ counterpartyId: client.id, description: quoteForm.description, amount: Number(quoteForm.amount || 0), currency: "USD" }) });
      setQuoteForm({ description: "", amount: "" });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function move(id: string, status: string) {
    try { await api(`/api/modules/crm/quotes/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  async function terminate(id: string) {
    try { await api(`/api/modules/crm/contracts/${id}/terminate`, { method: "POST" }); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Клиенты и договоры</h2>
      {error && <p className="error">{error}</p>}
      {overview && (
        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card"><span className="muted">Действующих договоров</span><strong style={{ fontSize: 24 }}>{overview.activeContracts}</strong></div>
          <div className="card"><span className="muted">Истекают за 30 дней</span><strong style={{ fontSize: 24 }}>{overview.expiringContracts}</strong></div>
          <div className="card"><span className="muted">Открытых предложений</span><strong style={{ fontSize: 24 }}>{overview.openQuotes}</strong></div>
          <div className="card"><span className="muted">Просроченных</span><strong style={{ fontSize: 24 }}>{overview.expiredQuotes}</strong></div>
        </div>
      )}
      <h3>Договоры</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 180 }} placeholder="Номер" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
          <select style={{ maxWidth: 140 }} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.keys(KIND).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
          </select>
          <input style={{ maxWidth: 150 }} type="date" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} />
          <input style={{ maxWidth: 150 }} type="date" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} />
          <button className="primary" onClick={createContract}>Создать</button>
        </div>
      </div>
      <table><thead><tr><th>Номер</th><th>Клиент</th><th>Тип</th><th>Период</th><th>Валюта</th><th>Статус</th><th></th></tr></thead><tbody>
        {contracts.map((c) => (
          <tr key={c.id}><td><strong>{c.number}</strong></td><td>{c.counterparty}</td><td>{KIND[c.kind] ?? c.kind}</td>
            <td className="muted">{c.valid_from} — {c.valid_to ?? "бессрочно"}</td><td>{c.currency}{c.rate ? " · " + c.rate : ""}</td>
            <td><span className="badge">{STATUS[c.status] ?? c.status}</span>{c.active ? "" : <span className="muted"> не действует</span>}</td>
            <td>{c.status === "active" && <button className="chip" onClick={() => terminate(c.id)}>Расторгнуть</button>}</td></tr>
        ))}
        {contracts.length === 0 && <tr><td colSpan={7} className="muted">Договоров нет</td></tr>}
      </tbody></table>
      <h3>Предложения</h3>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 320 }} placeholder="Описание" value={quoteForm.description} onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })} />
          <input style={{ maxWidth: 140 }} placeholder="Сумма USD" value={quoteForm.amount} onChange={(e) => setQuoteForm({ ...quoteForm, amount: e.target.value })} />
          <button className="primary" onClick={createQuote}>Добавить</button>
        </div>
      </div>
      <table><thead><tr><th>Описание</th><th>Клиент</th><th>Сумма</th><th>Действует до</th><th>Статус</th><th></th></tr></thead><tbody>
        {quotes.map((q) => (
          <tr key={q.id}><td>{q.description}</td><td className="muted">{q.counterparty}</td><td>{Number(q.amount).toLocaleString("ru-RU")} {q.currency}</td>
            <td className="muted">{q.valid_until ?? "—"}</td><td><span className="badge">{STATUS[q.status] ?? q.status}</span></td>
            <td>{q.status === "draft" && <button className="chip" onClick={() => move(q.id, "sent")}>Отправить</button>}
              {q.status === "sent" && <button className="chip" onClick={() => move(q.id, "accepted")}>Принять</button>}</td></tr>
        ))}
        {quotes.length === 0 && <tr><td colSpan={6} className="muted">Предложений нет</td></tr>}
      </tbody></table>
    </section>
  );
}