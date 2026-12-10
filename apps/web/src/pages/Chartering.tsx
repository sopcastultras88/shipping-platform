import { useEffect, useState } from "react";
import { api } from "../api";

interface Party { id: string; fixture_no: string; kind: string; rate: string; currency: string; status: string; laytime_hours: string; vessel: string; counterparty: string; }
interface Statement { id: string; commenced_at: string; completed_at: string; used_hours: string; demurrage_hours: string; amount: string; direction: string; status: string; }
interface Vessel { id: string; name: string; }
interface Counterparty { id: string; name: string; kind: string; }

export default function Chartering() {
  const [parties, setParties] = useState<Party[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [detail, setDetail] = useState<{ party: Party; statements: Statement[] } | null>(null);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [clients, setClients] = useState<Counterparty[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ fixtureNo: "", rate: "25", laytimeHours: "72", demurragePerDay: "12000", despatchPerDay: "6000" });
  const [period, setPeriod] = useState({ commencedAt: "2026-12-01T00:00", completedAt: "2026-12-05T00:00" });

  async function load() {
    try {
      setParties((await api<{ items: Party[] }>("/api/modules/charter/charter-parties")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }

  async function loadDetail(id: string) {
    setSelected(id);
    if (!id) { setDetail(null); return; }
    try { setDetail(await api<{ party: Party; statements: Statement[] }>("/api/modules/charter/charter-parties/" + id)); }
    catch (e) { setError(String(e)); }
  }

  useEffect(() => {
    load();
    api<{ items: Vessel[] }>("/api/core/masterdata/vessels").then((d) => setVessels(d.items)).catch(() => undefined);
    api<{ items: Counterparty[] }>("/api/core/masterdata/counterparties").then((d) => setClients(d.items)).catch(() => undefined);
  }, []);

  async function create() {
    const vesselId = vessels[0]?.id;
    const counterpartyId = (clients.find((c) => c.kind === "client") ?? clients[0])?.id;
    if (!vesselId || !counterpartyId) { setError("Нужны судно и контрагент"); return; }
    try {
      await api("/api/modules/charter/charter-parties", { method: "POST", body: JSON.stringify({
        vesselId, counterpartyId, fixtureNo: form.fixtureNo || "FIX-" + Date.now(), kind: "voyage",
        rate: Number(form.rate), currency: "USD", laytimeHours: Number(form.laytimeHours),
        demurragePerDay: Number(form.demurragePerDay), despatchPerDay: Number(form.despatchPerDay)
      }) });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function addStatement() {
    if (!selected) return;
    try {
      await api(`/api/modules/charter/charter-parties/${selected}/statements`, { method: "POST", body: JSON.stringify({
        commencedAt: new Date(period.commencedAt).toISOString(), completedAt: new Date(period.completedAt).toISOString()
      }) });
      await loadDetail(selected);
    } catch (e) { setError(String(e)); }
  }

  async function approve(id: string) {
    try { await api(`/api/modules/charter/statements/${id}/approve`, { method: "POST" }); await loadDetail(selected); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Чартеринг</h2>
      {error && <p className="error">{error}</p>}
      <div className="card" style={{ margin: "12px 0" }}>
        <h3 style={{ margin: 0 }}>Новая чартер-партия</h3>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 180 }} placeholder="Номер фикстуры" value={form.fixtureNo} onChange={(e) => setForm({ ...form, fixtureNo: e.target.value })} />
          <input style={{ maxWidth: 100 }} placeholder="Ставка" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
          <input style={{ maxWidth: 120 }} placeholder="Laytime, ч" value={form.laytimeHours} onChange={(e) => setForm({ ...form, laytimeHours: e.target.value })} />
          <input style={{ maxWidth: 130 }} placeholder="Demurrage/сутки" value={form.demurragePerDay} onChange={(e) => setForm({ ...form, demurragePerDay: e.target.value })} />
          <button className="primary" onClick={create}>Создать</button>
        </div>
      </div>
      <table><thead><tr><th>Фикстура</th><th>Судно</th><th>Контрагент</th><th>Тип</th><th>Ставка</th><th>Laytime</th><th>Статус</th></tr></thead><tbody>
        {parties.map((p) => (
          <tr key={p.id} className="clickable" onClick={() => loadDetail(p.id)}>
            <td><strong>{p.fixture_no}</strong></td><td>{p.vessel}</td><td>{p.counterparty}</td>
            <td>{p.kind}</td><td>{p.rate} {p.currency}</td><td>{p.laytime_hours} ч</td><td><span className="badge">{p.status}</span></td>
          </tr>
        ))}
        {parties.length === 0 && <tr><td colSpan={7} className="muted">Партий нет</td></tr>}
      </tbody></table>
      {detail && (
        <>
          <h3>Расчёты по {detail.party.fixture_no}</h3>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <input type="datetime-local" style={{ maxWidth: 220 }} value={period.commencedAt} onChange={(e) => setPeriod({ ...period, commencedAt: e.target.value })} />
            <input type="datetime-local" style={{ maxWidth: 220 }} value={period.completedAt} onChange={(e) => setPeriod({ ...period, completedAt: e.target.value })} />
            <button className="primary" onClick={addStatement}>Рассчитать</button>
          </div>
          <table><thead><tr><th>Начало</th><th>Окончание</th><th>Использовано, ч</th><th>Сверх, ч</th><th>Сумма</th><th>Итог</th><th></th></tr></thead><tbody>
            {detail.statements.map((s) => (
              <tr key={s.id}>
                <td className="muted">{s.commenced_at}</td><td className="muted">{s.completed_at}</td>
                <td>{s.used_hours}</td><td>{s.demurrage_hours}</td><td><strong>{s.amount}</strong></td>
                <td>{s.direction === "demurrage" ? "демередж" : s.direction === "despatch" ? "диспач" : "без штрафа"} · {s.status === "approved" ? "утверждён" : "черновик"}</td>
                <td>{s.status !== "approved" && <button className="chip" onClick={() => approve(s.id)}>Утвердить</button>}</td>
              </tr>
            ))}
            {detail.statements.length === 0 && <tr><td colSpan={7} className="muted">Расчётов нет</td></tr>}
          </tbody></table>
        </>
      )}
    </section>
  );
}