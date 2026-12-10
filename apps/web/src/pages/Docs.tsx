import { useCallback, useEffect, useState } from "react";
import { api, apiUrl, getSession } from "../api";

interface Doc { id: string; title: string; kind: string; entity_type: string; expires_on?: string; status: string; versions: number; expiry: string; }
interface Version { id: string; version: number; filename: string; content_type: string; size_bytes: number; sha256: string; uploaded_by: string; }
interface Detail { document: Doc; versions: Version[]; expiry: string; }

const KIND: Record<string, string> = { certificate: "сертификат", contract: "договор", charter: "чартер", manual: "руководство", report: "отчёт", other: "прочее" };

export default function Docs() {
  const [items, setItems] = useState<Doc[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ title: "", kind: "certificate" });

  const load = useCallback(async () => {
    try { setItems((await api<{ items: Doc[] }>("/api/modules/docs/documents")).items); setError(""); }
    catch (e) { setError(String(e)); }
  }, []);

  async function open(id: string) {
    setSelected(id);
    try { setDetail(await api<Detail>("/api/modules/docs/documents/" + id)); }
    catch (e) { setError(String(e)); }
  }

  useEffect(() => { load(); }, [load]);

  async function create() {
    try {
      const vessels = await api<{ items: Array<{ id: string }> }>("/api/core/masterdata/vessels");
      await api("/api/modules/docs/documents", { method: "POST", body: JSON.stringify({ title: form.title, kind: form.kind, entityType: "vessel", entityId: vessels.items[0]?.id }) });
      setForm({ ...form, title: "" });
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function upload(file: File) {
    if (!selected) { setError("Сначала выберите документ"); return; }
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    try {
      await api(`/api/modules/docs/documents/${selected}/versions`, { method: "POST", body: JSON.stringify({ filename: file.name, contentType: file.type || "application/pdf", dataBase64: btoa(binary) }) });
      await open(selected);
      await load();
    } catch (e) { setError(String(e)); }
  }

  async function download(docId: string, v: Version) {
    const s = getSession();
    const res = await fetch(apiUrl(`/api/modules/docs/documents/${docId}/versions/${v.id}`), {
      headers: s ? { "x-tenant-code": s.tenantCode, "x-user-email": s.email } : {}
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = v.filename; a.click();
    URL.revokeObjectURL(url);
  }

  async function archive(id: string) {
    try { await api(`/api/modules/docs/documents/${id}/archive`, { method: "POST" }); await open(id); await load(); }
    catch (e) { setError(String(e)); }
  }

  return (
    <section>
      <h2>Документы</h2>
      {error && <p className="error">{error}</p>}
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <input style={{ maxWidth: 320 }} placeholder="Название документа" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select style={{ maxWidth: 160 }} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.keys(KIND).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
          </select>
          <button className="primary" onClick={create}>Создать</button>
        </div>
      </div>
      <table><thead><tr><th>Название</th><th>Тип</th><th>Версий</th><th>Срок</th><th>Статус</th></tr></thead><tbody>
        {items.map((d) => (
          <tr key={d.id} className="clickable" onClick={() => open(d.id)}>
            <td><strong>{d.title}</strong></td><td>{KIND[d.kind] ?? d.kind}</td><td>{d.versions}</td>
            <td className={d.expiry === "expired" ? "error" : d.expiry === "warning" ? "" : "muted"}>{d.expires_on ?? "—"}</td>
            <td><span className="badge">{d.status === "active" ? "активен" : "архив"}</span></td>
          </tr>
        ))}
        {items.length === 0 && <tr><td colSpan={5} className="muted">Документов нет</td></tr>}
      </tbody></table>
      {detail && (
        <>
          <h3>{detail.document.title} · версии</h3>
          <div className="row" style={{ marginBottom: 8 }}>
            <input type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
            {detail.document.status === "active" && <button className="chip" onClick={() => archive(detail.document.id)}>В архив</button>}
          </div>
          <table><thead><tr><th>Версия</th><th>Файл</th><th>Размер</th><th>Кто загрузил</th><th>SHA-256</th><th></th></tr></thead><tbody>
            {detail.versions.map((v) => (
              <tr key={v.id}><td>{v.version}</td><td>{v.filename}</td><td>{Math.round(v.size_bytes / 1024)} КБ</td>
                <td className="muted">{v.uploaded_by}</td><td className="muted">{v.sha256.slice(0, 12)}…</td>
                <td><button className="chip" onClick={() => download(detail.document.id, v)}>Скачать</button></td></tr>
            ))}
            {detail.versions.length === 0 && <tr><td colSpan={6} className="muted">Версий нет</td></tr>}
          </tbody></table>
        </>
      )}
    </section>
  );
}