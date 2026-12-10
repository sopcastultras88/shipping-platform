import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

interface Req { id: string; number: string; status: string; vessel: string; requested_by: string; estimate: string; }
interface Po { id: string; number: string; status: string; requisition: string; supplier: string; }
interface Stock { id: string; description: string; unit_code: string; quantity: string; }
interface Vessel { id: string; name: string; }
interface Supplier { id: string; name: string; kind: string; }

const ST: Record<string, string> = {
  draft: "черновик", submitted: "на согласовании", approved: "согласована",
  rejected: "отклонена", ordered: "заказана", received: "получена", cancelled: "отменена"
};

export default function Procurement() {
  const [rows, setRows] = useState<Req[]>([]);
  const [pos, setPos] = useState<Po[]>([]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [status, setStatus] = useState("all");
  const [error, setError] = useState("");
  const [form, setForm] = useState({ vesselId: "", description: "", quantity: "1", unitCode: "KG" });

  const load = useCallback(async () => {
    try {
      const q = status === "all" ? "" : "?status=" + status;
      setRows((await api<{ items: Req[] }>("/api/modules/procurement/requisitions" + q)).items);
      setPos((await api<{ items: Po[] }>("/api/modules/procurement/purchase-orders")).items);
      setStock((await api<{ items: Stock[] }>("/api/modules/procurement/stock")).items);
      setError("");
    } catch (e) { setError(String(e)); }
  }, [status]);

  useEffect(() => {
    load();
    api<{ items: Vessel[] }>("/api/core/masterdata/vessels").then((d) => {
      setVessels(d.items);
      setForm((f) => ({ ...f, vesselId: f.vesselId || d.items[0]?.id || "" }));
    }).catch(() => undefined);
    api<{ items: Supplier[] }>("/api/core/masterdata/counterparties")
      .then((d) => setSuppliers(d.items.filter((c) => c.kind === "supplier")))
      .catch(() => undefined);
  }, [load]);

  async function act(path: string, body?: unknown) {
    try { await api(path, { method: "POST", body: JSON.stringify(body ?? {}) }); await load(); }
    catch (e) { setError(String(e)); }
  }

  async function create() {
    await act("/api/modules/procurement/requisitions", {
      vesselId: form.vesselId,
      lines: [{ description: form.description, quantity: Number(form.quantity), unitCode: form.unitCode }]
    });
    setForm((f) => ({ ...f, description: "" }));
  }

  const poFor = (reqNumber: string) => pos.find((p) => p.requisition === reqNumber);

  return (
    <section>
      <div className="row between">
        <h2>Снабжение</h2>
        <div className="filters">
          {["all", "draft", "submitted", "approved", "received"].map((s) => (
            <button key={s} className={status === s ? "chip on" : "chip"} onClick={() => setStatus(s)}>{s === "all" ? "все" : ST[s]}</button>
          ))}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="card" style={{ margin: "12px 0" }}>
        <h3 style={{ margin: 0 }}>Новая заявка</h3>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select style={{ maxWidth: 220 }} value={form.vesselId} onChange={(e) => setForm({ ...form, vesselId: e.target.value })}>
            {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <input style={{ maxWidth: 260 }} placeholder="Что нужно" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input style={{ maxWidth: 90 }} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <select style={{ maxWidth: 90 }} value={form.unitCode} onChange={(e) => setForm({ ...form, unitCode: e.target.value })}>
            {["KG", "MT", "L", "M3"].map((u) => <option key={u}>{u}</option>)}
          </select>
          <button className="primary" onClick={create}>Создать</button>
        </div>
      </div>
      <table><thead><tr><th>Номер</th><th>Судно</th><th>Статус</th><th>Автор</th><th>Оценка</th><th></th></tr></thead><tbody>
        {rows.map((r) => {
          const po = poFor(r.number);
          return (
            <tr key={r.id}>
              <td><strong>{r.number}</strong></td><td>{r.vessel}</td>
              <td><span className="badge">{ST[r.status] ?? r.status}</span></td>
              <td className="muted">{r.requested_by}</td><td>{Number(r.estimate).toFixed(2)}</td>
              <td className="actions" style={{ margin: 0 }}>
                {r.status === "draft" && <button className="chip" onClick={() => act(`/api/modules/procurement/requisitions/${r.id}/submit`)}>Отправить</button>}
                {r.status === "submitted" && <>
                  <button className="chip" onClick={() => act(`/api/modules/procurement/requisitions/${r.id}/approve`)}>Согласовать</button>
                  <button className="chip" onClick={() => { const reason = prompt("Причина отказа"); if (reason) act(`/api/modules/procurement/requisitions/${r.id}/reject`, { reason }); }}>Отклонить</button>
                </>}
                {r.status === "approved" && suppliers.length > 0 && (
                  <button className="chip" onClick={() => act(`/api/modules/procurement/requisitions/${r.id}/order`, { supplierId: suppliers[0].id })}>Заказать</button>
                )}
                {po && po.status === "ordered" && <button className="chip" onClick={() => act(`/api/modules/procurement/purchase-orders/${po.id}/receive`)}>Принять</button>}
              </td>
            </tr>
          );
        })}
        {rows.length === 0 && <tr><td colSpan={6} className="muted">Заявок нет</td></tr>}
      </tbody></table>
      <h3>Склад на борту</h3>
      <table><thead><tr><th>Позиция</th><th>Единица</th><th>Количество</th></tr></thead><tbody>
        {stock.map((s) => <tr key={s.id}><td>{s.description}</td><td>{s.unit_code}</td><td>{s.quantity}</td></tr>)}
        {stock.length === 0 && <tr><td colSpan={3} className="muted">Пусто</td></tr>}
      </tbody></table>
    </section>
  );
}