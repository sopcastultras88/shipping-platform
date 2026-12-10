import { useCallback, useEffect, useState } from "react";
import { enqueue, outbox, type OutboxOp } from "./db";
import { HEADERS, pull, push } from "./sync";

function uuid(): string {
  return crypto.randomUUID();
}

export default function App() {
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [queue, setQueue] = useState<OutboxOp[]>([]);
  const [status, setStatus] = useState<string>("");
  const [vessels, setVessels] = useState<Array<{ id: string; name: string }>>([]);
  const [vesselId, setVesselId] = useState<string>("");
  const [voyageId, setVoyageId] = useState<string>("");
  const [speed, setSpeed] = useState<string>("");
  const [rob, setRob] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [severity, setSeverity] = useState<string>("medium");

  const refresh = useCallback(async () => { setQueue(await outbox()); }, []);

  useEffect(() => {
    refresh();
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    fetch("/api/core/masterdata/vessels", { headers: HEADERS })
      .then((r) => r.json())
      .then((d) => { setVessels(d.items ?? []); if (d.items?.length) setVesselId(d.items[0].id); })
      .catch(() => setStatus("Судовой справочник недоступен, работаем офлайн"));
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [refresh]);

  async function addNoon() {
    const op: OutboxOp = {
      id: uuid(),
      entity: "noon_report",
      action: "create",
      payload: { reportedAt: new Date().toISOString(), speedKn: speed ? Number(speed) : undefined, robMt: rob ? Number(rob) : undefined, voyageId: voyageId || undefined },
      createdAt: Date.now()
    };
    await enqueue(op);
    setSpeed(""); setRob("");
    setStatus("Отчёт в очереди");
    await refresh();
  }

  async function addDefect() {
    if (!description.trim() || !vesselId) { setStatus("Нужны судно и описание"); return; }
    const op: OutboxOp = {
      id: uuid(),
      entity: "defect",
      action: "create",
      payload: { description: description.trim(), severity, vesselId, voyageId: voyageId || undefined },
      createdAt: Date.now()
    };
    await enqueue(op);
    setDescription("");
    setStatus("Дефект в очереди");
    await refresh();
  }

  async function syncNow() {
    setStatus("Синхронизация…");
    try {
      const p = await push();
      const g = await pull();
      setStatus("Отправлено: " + p.applied + ", конфликтов: " + p.conflicts + ", получено: " + g.count);
      await refresh();
    } catch (e) {
      setStatus("Синхронизация не удалась: " + String(e));
    }
  }

  return (
    <main>
      <header>
        <h1>Борт · судно</h1>
        <span className={online ? "pill ok" : "pill bad"}>{online ? "связь есть" : "офлайн"}</span>
      </header>
      <p className="muted">Очередь: {queue.length}. Отправка при появлении связи.</p>
      <section>
        <h2>Судно</h2>
        <select value={vesselId} onChange={(e) => setVesselId(e.target.value)}>
          {vessels.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        <input placeholder="ID рейса (необязательно)" value={voyageId} onChange={(e) => setVoyageId(e.target.value)} />
      </section>
      <section>
        <h2>Noon report</h2>
        <input placeholder="Скорость, узлы" value={speed} onChange={(e) => setSpeed(e.target.value)} inputMode="decimal" />
        <input placeholder="ROB, тонны" value={rob} onChange={(e) => setRob(e.target.value)} inputMode="decimal" />
        <button onClick={addNoon}>Сохранить локально</button>
      </section>
      <section>
        <h2>Дефект</h2>
        <textarea placeholder="Что случилось" value={description} onChange={(e) => setDescription(e.target.value)} />
        <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
          <option value="low">низкая</option>
          <option value="medium">средняя</option>
          <option value="high">высокая</option>
          <option value="critical">критическая</option>
        </select>
        <button onClick={addDefect}>Сохранить локально</button>
      </section>
      <section>
        <button className="primary" onClick={syncNow} disabled={!online}>Синхронизировать</button>
        <p>{status}</p>
      </section>
      <section>
        <h2>В очереди</h2>
        <ul>
          {queue.map((q) => <li key={q.id}>{q.entity} · {new Date(q.createdAt).toLocaleTimeString()}</li>)}
          {queue.length === 0 && <li className="muted">пусто</li>}
        </ul>
      </section>
    </main>
  );
}