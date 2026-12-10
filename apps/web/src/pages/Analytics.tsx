import { useEffect, useState } from "react";
import { api } from "../api";

interface Kpi {
  fleet: { total: number; active: number; completed: number; vesselsInVoyage: number; utilizationPct: number };
  efficiency: { consumptionMt: number; distanceNm: number; mtPerMile: number | null; voyagesCounted: number };
}

export default function Analytics() {
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Kpi>("/api/core/analytics/kpi").then(setKpi).catch((e) => setError(String(e)));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!kpi) return <p className="muted">Загрузка…</p>;

  return (
    <section>
      <h2>Аналитика</h2>
      <div className="cards" style={{ marginTop: 16 }}>
        <div className="card">
          <span className="muted">Загрузка флота</span>
          <strong style={{ fontSize: 28 }}>{kpi.fleet.utilizationPct}%</strong>
          <span className="muted">в работе {kpi.fleet.active} из {kpi.fleet.total} рейсов, судов в рейсе: {kpi.fleet.vesselsInVoyage}</span>
        </div>
        <div className="card">
          <span className="muted">Расход топлива на милю</span>
          <strong style={{ fontSize: 28 }}>{kpi.efficiency.mtPerMile === null ? "—" : kpi.efficiency.mtPerMile}</strong>
          <span className="muted">т/миля · {kpi.efficiency.consumptionMt} т на {kpi.efficiency.distanceNm} миль · рейсов: {kpi.efficiency.voyagesCounted}</span>
        </div>
      </div>
      <h3>Пояснение</h3>
      <p className="muted">Загрузка флота — доля рейсов в работе от общего числа. Расход на милю считается по завершённым и текущим рейсам, где есть и расход топлива, и пройденное расстояние.</p>
    </section>
  );
}