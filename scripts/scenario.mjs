// Сквозной сценарий: рейс от создания до сигнала о перерасходе.
// Запуск: node scripts/scenario.mjs   (нужен работающий API на 127.0.0.1:3000)
const B = process.env.API_URL ?? "http://127.0.0.1:3000";
const H = (email) => ({ "x-tenant-code": "demo", "x-user-email": email, "content-type": "application/json" });
const ADMIN = "admin@demo.shipping";
const OPS = "ops@demo.shipping";
const ACCOUNT = "finance@demo.shipping";
let failed = 0;

async function call(path, email, opts = {}) {
  const r = await fetch(B + path, { ...opts, headers: H(email) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : {} };
}
function check(name, ok, detail = "") {
  console.log((ok ? "  OK  " : " FAIL ") + name + (detail ? " — " + detail : ""));
  if (!ok) failed += 1;
}

async function main() {
  console.log("\n1. Справочники");
  const vessels = (await call("/api/core/masterdata/vessels", ADMIN)).body.items;
  const ports = (await call("/api/core/masterdata/ports", ADMIN)).body.items;
  const clients = (await call("/api/core/masterdata/counterparties", ADMIN)).body.items;
  check("судно и два порта есть", vessels.length > 0 && ports.length > 1, vessels[0]?.name);

  console.log("\n2. Создание рейса со сметой");
  // Даты разносим от запуска к запуску, иначе судно уже занято прошлым прогоном.
  const offset = 7 + Math.floor(Math.random() * 120);
  const start = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const end = new Date(Date.now() + (offset + 10) * 86400000).toISOString().slice(0, 10);
  const created = await call("/api/modules/voyage-ops/voyages/full", OPS, {
    method: "POST",
    body: JSON.stringify({
      vesselId: vessels[0].id,
      plannedStart: start,
      plannedEnd: end,
      loadPortId: ports[0].id,
      dischargePortId: ports[1].id,
      terms: { chartererId: clients[0]?.id, cargoName: "Пшеница", cargoType: "bulk", quantity: 5000, unitCode: "MT", freightBasis: "per_unit", freightRate: 30, currency: "USD", fxRate: 1, commissionPct: 2.5 },
      costs: [{ category: "port", amount: 12000 }, { category: "agency", amount: 3000 }, { category: "crew", amount: 5000 }],
      fuel: [{ fuelType: "VLSFO", plannedMt: 90, pricePerMt: 600 }]
    })
  });
  check("рейс создан", created.status === 201, created.body.number ?? JSON.stringify(created.body));
  const voyageId = created.body.voyageId;
  const estimate = created.body.estimate ?? {};
  check("смета посчитана", estimate.totalCost > 0, "затраты " + estimate.totalCost + ", TCE " + estimate.tcePerDay);

  console.log("\n3. Рейс в работе");
  const detail = await call(`/api/modules/voyage-ops/voyages/${voyageId}`, OPS);
  const vesselId = detail.body.voyage.vessel_id;
  const started = await call(`/api/modules/voyage-ops/voyages/${voyageId}/status`, OPS, { method: "POST", body: JSON.stringify({ status: "in_progress" }) });
  check("статус в работе", started.status === 200 || started.status === 201, String(started.status));

  console.log("\n4. Суточный отчёт и расход топлива");
  const noon = await call(`/api/modules/voyage-ops/voyages/${voyageId}/noon-reports`, OPS, {
    method: "POST",
    body: JSON.stringify({ reportedAt: new Date().toISOString(), speedKn: 13.5, distanceNm: 320, robMt: 180 })
  });
  check("суточный отчёт принят", noon.status === 200 || noon.status === 201, String(noon.status));
  const cons = await call("/api/modules/fuel-ops/consumption", OPS, {
    method: "POST",
    body: JSON.stringify({ voyageId, vesselId, day: new Date().toISOString().slice(0, 10), fuelType: "VLSFO", quantityMt: 24 })
  });
  check("расход топлива внесён", cons.status === 201, String(cons.status));

  console.log("\n5. Факт затрат и утверждение");
  const cost1 = await call("/api/modules/finance/costs", ACCOUNT, { method: "POST", body: JSON.stringify({ voyageId, category: "fuel", amount: 72000, currency: "USD", fxRate: 1, note: "бункеровка" }) });
  const cost2 = await call("/api/modules/finance/costs", ACCOUNT, { method: "POST", body: JSON.stringify({ voyageId, category: "port", amount: 15000, currency: "USD", fxRate: 1 }) });
  check("факт затрат внесён", cost1.status === 201 && cost2.status === 201, String(cost1.status) + "/" + String(cost2.status));
  const opApprove = await call(`/api/modules/finance/costs/${cost1.body.id}/approve`, OPS, { method: "POST" });
  check("оператор утвердить не может", opApprove.status === 403, String(opApprove.status));
  const ap1 = await call(`/api/modules/finance/costs/${cost1.body.id}/approve`, ADMIN, { method: "POST" });
  const ap2 = await call(`/api/modules/finance/costs/${cost2.body.id}/approve`, ADMIN, { method: "POST" });
  check("администратор утверждает", ap1.status === 200 && ap2.status === 200, String(ap1.status) + "/" + String(ap2.status));

  console.log("\n6. План против факта");
  const variance = await call(`/api/modules/finance/voyages/${voyageId}/variance`, ADMIN);
  check("отклонение посчитано", variance.status === 200, "план " + variance.body.planned + ", факт " + variance.body.actual + ", " + variance.body.variancePct + "%, " + variance.body.status);

  console.log("\n7. Уведомление о перерасходе");
  await call("/api/core/modules/notify/install", ADMIN, { method: "POST" });
  await call("/api/core/modules/notify/activate", ADMIN, { method: "POST" });
  const scan = await call("/api/modules/notify/scan", ACCOUNT, { method: "POST" });
  check("скан выполнен", scan.status === 200, "новых " + scan.body.created);
  const alerts = await call("/api/modules/notify/alerts?status=open", ADMIN);
  const mine = alerts.body.items.filter((a) => a.entity_id === voyageId);
  check("оповещение по рейсу есть", mine.length > 0, mine.map((a) => a.rule_code + " / " + a.severity).join(", "));

  console.log("\n8. P&L рейса");
  const pnl = await call(`/api/modules/finance/voyages/${voyageId}/pnl`, ADMIN);
  check("P&L отдаётся", pnl.status === 200, "доход " + pnl.body.revenue + ", затраты " + pnl.body.costs + ", TCE " + pnl.body.tce);

  console.log("\n" + (failed === 0 ? "Сценарий пройден целиком" : "Провалено проверок: " + failed));
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error("Сценарий упал:", e.message); process.exit(1); });