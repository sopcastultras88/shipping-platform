import { writeFile } from "node:fs/promises";

const B = process.env.API_URL ?? "http://127.0.0.1:3000";
const USER = process.env.DEMO_USER ?? "admin@demo.shipping";
const TENANT = process.env.DEMO_TENANT ?? "demo";
const headers = { "x-tenant-code": TENANT, "x-user-email": USER, "content-type": "application/json" };
const lines = [];

function step(title) {
  lines.push("");
  lines.push("## " + title);
  console.log("\n## " + title);
}

function say(msg) {
  lines.push("- " + msg);
  console.log("- " + msg);
}

async function get(path) {
  const r = await fetch(B + path, { headers });
  if (!r.ok) throw new Error(path + " -> " + r.status);
  return r.json();
}

const num = (v) => Number(v ?? 0).toLocaleString("ru-RU");

step("1. Проверка сервиса");
const health = await get("/api/health");
say("API отвечает, статус " + (health.status ?? "ok"));

step("2. Модули");
const mods = await get("/api/core/modules");
const active = mods.items.filter((m) => m.state === "active");
say("активных модулей: " + active.length + " — " + active.map((m) => m.id).join(", "));

step("3. Флот и рейсы");
const vessels = await get("/api/core/masterdata/vessels");
const voyages = await get("/api/modules/voyage-ops/voyages");
say("судов в справочнике: " + vessels.items.length);
say("рейсов: " + voyages.items.length);
const demoVoyage = voyages.items.find((v) => v.number === "VOY-2026-100") ?? voyages.items[0];
say("демо-рейс " + demoVoyage.number + ", статус " + demoVoyage.status);

step("4. Топливо");
const rob = await get("/api/modules/fuel-ops/rob");
const consumption = await get("/api/modules/fuel-ops/consumption");
say("записей остатков: " + (rob.items?.length ?? 0) + ", суточных расходов: " + (consumption.items?.length ?? 0));
try {
  const report = await get("/api/modules/fuel-ops/report/" + demoVoyage.id);
  say("данные по расходу за рейс получены");
} catch {
  say("отчёт по топливу за рейс пока пуст");
}

step("5. Чартер и сталийное время");
const parties = await get("/api/modules/charter/charter-parties");
say("чартер-партий: " + parties.items.length);
if (parties.items[0]) say("первая партия: " + (parties.items[0].number ?? parties.items[0].id.slice(0, 8)));

step("6. Финансы и P&L рейса");
const pnl = await get("/api/modules/finance/voyages/" + demoVoyage.id + "/pnl");
say("доход " + num(pnl.revenue) + ", затраты " + num(pnl.costs));
say("маржа " + num(pnl.margin) + ", TCE в сутки " + num(pnl.tce));
if (pnl.byCategory) say("по категориям: " + Object.entries(pnl.byCategory).map(([k, v]) => k + " " + num(v)).join(", "));
const fin = await get("/api/modules/finance/summary");
say("дебиторка " + num(fin.receivable) + ", кредиторка " + num(fin.payable));

step("7. Порт");
const portSummary = await get("/api/modules/port/summary");
say("причалов " + portSummary.berths + ", судозаходов " + portSummary.calls + ", на причале " + portSummary.activeCalls);
say("средняя стоянка " + portSummary.avgStayHours + " ч, грузооборот " + num(portSummary.throughput) + " т");

step("8. Документы");
const docs = await get("/api/modules/docs/documents");
say("документов: " + docs.items.length + ", с истекающим сроком: " + docs.items.filter((d) => d.expiry === "warning").length);

step("9. Клиенты и договоры");
const crm = await get("/api/modules/crm/overview");
say("действующих договоров " + crm.activeContracts + ", истекают за 30 дней " + crm.expiringContracts);
say("открытых предложений " + crm.openQuotes + ", просроченных " + crm.expiredQuotes);

say("");
say("прогон завершён, отчёт сохранён в docs/demo-report.md");

const stamp = new Date().toISOString().slice(0, 19).replace("T", " ");
await writeFile("docs/demo-report.md", "# Демо-прогон\n\nДата: " + stamp + "\nПользователь: " + USER + "\n" + lines.join("\n") + "\n", "utf8");