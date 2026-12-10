import { useEffect, useState } from "react";
import type { HealthPayload } from "@shipping/contracts";

export default function App() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
      .catch((e) => setError(String(e)));
  }, []);

  return (
    <main>
      <h1>Shipping Platform</h1>
      <p>Скелет платформы: ядро, модули и бортовой офлайн-канал.</p>
      <section>
        <h2>Состояние API</h2>
        {error && <p className="fail">Нет связи с API: {error}</p>}
        {!error && !health && <p>Проверка…</p>}
        {health && <pre>{JSON.stringify(health, null, 2)}</pre>}
      </section>
    </main>
  );
}