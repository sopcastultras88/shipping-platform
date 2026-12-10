import { Injectable } from "@nestjs/common";
import { withTenant } from "../db";

export interface FleetKpi {
  total: number;
  active: number;
  completed: number;
  vesselsInVoyage: number;
  utilizationPct: number;
}

export interface EfficiencyKpi {
  consumptionMt: number;
  distanceNm: number;
  mtPerMile: number | null;
  voyagesCounted: number;
}

@Injectable()
export class AnalyticsService {
  async fleet(tenantId: string): Promise<FleetKpi> {
    return withTenant(tenantId, async (c) => {
      const r = await c.query("select total, active, completed, vessels_in_voyage from mod_voyage.v_voyage_stats where tenant_id = $1", [tenantId]);
      const row = r.rows[0] ?? { total: 0, active: 0, completed: 0, vessels_in_voyage: 0 };
      const total = Number(row.total);
      return {
        total,
        active: Number(row.active),
        completed: Number(row.completed),
        vesselsInVoyage: Number(row.vessels_in_voyage),
        utilizationPct: total > 0 ? Math.round((Number(row.active) / total) * 1000) / 10 : 0
      };
    });
  }

  async efficiency(tenantId: string): Promise<EfficiencyKpi> {
    return withTenant(tenantId, async (c) => {
      const r = await c.query(
        "select coalesce(sum(f.consumption_mt), 0) as consumption, coalesce(sum(d.distance_nm), 0) as distance, count(*) as voyages from mod_fuel.v_fuel_totals f join mod_voyage.v_leg_distance d on d.voyage_id = f.voyage_id and d.tenant_id = f.tenant_id where f.tenant_id = $1",
        [tenantId]
      );
      const row = r.rows[0];
      const consumption = Number(row.consumption);
      const distance = Number(row.distance);
      return {
        consumptionMt: Math.round(consumption * 1000) / 1000,
        distanceNm: Math.round(distance * 100) / 100,
        mtPerMile: distance > 0 ? Math.round((consumption / distance) * 100000) / 100000 : null,
        voyagesCounted: Number(row.voyages)
      };
    });
  }
}