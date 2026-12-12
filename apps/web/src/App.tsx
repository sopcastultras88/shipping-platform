import { useEffect, useState } from "react";
import { api, getSession, setSession, type Session } from "./api";
import Voyages from "./pages/Voyages";
import VoyageNew from "./pages/VoyageNew";
import Fuel from "./pages/Fuel";
import VoyageDetail from "./pages/VoyageDetail";
import Vessels from "./pages/Vessels";
import Analytics from "./pages/Analytics";
import Procurement from "./pages/Procurement";
import FleetTech from "./pages/FleetTech";
import Hse from "./pages/Hse";
import Crew from "./pages/Crew";
import Chartering from "./pages/Chartering";
import Finance from "./pages/Finance";
import Docs from "./pages/Docs";
import Port from "./pages/Port";
import Crm from "./pages/Crm";
import Notifications from "./pages/Notifications";
import "./styles.css";

const DEMO = [
  { email: "director@demo.shipping", name: "Директор Демо", role: "смотрит всё, утверждает" },
  { email: "finance@demo.shipping", name: "Бухгалтер Демо", role: "деньги и экипаж" },
  { email: "mechanic@demo.shipping", name: "Механик Демо", role: "техэксплуатация и снабжение" },
  { email: "hse@demo.shipping", name: "Безопасник Демо", role: "охрана труда и инциденты" },
  { email: "captain@demo.shipping", name: "Капитан Демо", role: "рейс и суточные отчёты" },
  { email: "admin@demo.shipping", name: "Админ Демо", role: "полный доступ" }
];

const NAV = [
  { path: "/voyages", label: "Рейсы", perm: "voyage.read" },
  { path: "/vessels", label: "Флот", perm: "masterdata.read" },
  { path: "/fleet", label: "Техэксплуатация", perm: "fleet.read" },
  { path: "/procurement", label: "Снабжение", perm: "proc.read" },
  { path: "/crew", label: "Экипаж", perm: "crew.read" },
  { path: "/charter", label: "Чартеринг", perm: "charter.read" },
  { path: "/fuel", label: "Топливо", perm: "fuel.read" },
  { path: "/finance", label: "Финансы", perm: "finance.read" },
  { path: "/docs", label: "Документы", perm: "docs.read" },
  { path: "/port", label: "Порт", perm: "port.read" },
  { path: "/clients", label: "Клиенты", perm: "crm.read" },
  { path: "/alerts", label: "Уведомления", perm: "notify.read" },
  { path: "/hse", label: "HSE", perm: "hse.read" },
  { path: "/analytics", label: "Аналитика", perm: "analytics.read" }
];

export default function App() {
  const [session, setS] = useState<Session | null>(getSession());
  const [route, setRoute] = useState<string>(location.hash.replace("#", "") || "/voyages");
  useEffect(() => {
    const existing = getSession();
    if (existing && (!existing.permissions || existing.permissions.length === 0)) {
      api<{ fullName: string; permissions: string[] }>("/api/core/me", { headers: { "x-tenant-code": existing.tenantCode, "x-user-email": existing.email } })
        .then((me) => { const upd: Session = { ...existing, name: me.fullName, permissions: me.permissions }; setSession(upd); setS(upd); })
        .catch(() => undefined);
    }
    const preselect = new URLSearchParams(location.search).get("as");
    if (preselect && !getSession()) {
      const s: Session = { tenantCode: new URLSearchParams(location.search).get("tenant") ?? "demo", email: preselect, name: preselect };
      setSession(s); setS(s);
      api<{ fullName: string; permissions: string[] }>("/api/core/me", { headers: { "x-tenant-code": s.tenantCode, "x-user-email": s.email } })
        .then((me) => { const upd: Session = { ...s, name: me.fullName, permissions: me.permissions }; setSession(upd); setS(upd); })
        .catch(() => undefined);
    }
    const on = () => setRoute(location.hash.replace("#", "") || "/voyages");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (p: string) => { location.hash = p; };
  async function login(email: string) {
    const me = await api<{ fullName: string; permissions: string[] }>("/api/core/me", { headers: { "x-tenant-code": "demo", "x-user-email": email } });
    const s: Session = { tenantCode: "demo", email, name: me.fullName, permissions: me.permissions };
    setSession(s); setS(s);
    go(me.permissions.includes("voyage.read") ? "/voyages" : "/alerts");
  }
  if (!session) {
    return (
      <main className="login">
        <h1>Shipping Platform</h1>
        <p className="muted">Демонстрационный вход, пароль не требуется.</p>
        {DEMO.map((u) => (
          <button key={u.email} className="card user" onClick={() => login(u.email)}>
            <strong>{u.name}</strong><span className="muted">{u.role} · {u.email}</span>
          </button>
        ))}
      </main>
    );
  }
  const parts = route.split("/");
  const isVoyage = route.startsWith("/voyages/") && parts.length === 3 && parts[2] !== "new";
  return (
    <div className="shell">
      <header className="top">
        <div className="brand" onClick={() => go("/voyages")}>Shipping Platform</div>
        <nav>
          {NAV.filter((n) => !session.permissions || session.permissions.includes(n.perm)).map((n) => (
            <a key={n.path} href={"#" + n.path} className={route.startsWith(n.path) ? "active" : ""}>{n.label}</a>
          ))}
        </nav>
        <div className="who">
          <span>{session.name}</span>
          <button className="link" onClick={() => { setSession(null); setS(null); }}>Выйти</button>
        </div>
      </header>
      <main className="page">
        {isVoyage && <VoyageDetail id={parts[2]} onBack={() => go("/voyages")} />}
        {route === "/voyages" && <Voyages onOpen={(id) => go("/voyages/" + id)} />}
        {route === "/voyages/new" && <VoyageNew onDone={(id) => go("/voyages/" + id)} />}
        {route === "/vessels" && <Vessels />}
        {route === "/fleet" && <FleetTech />}
        {route === "/procurement" && <Procurement />}
        {route === "/crew" && <Crew />}
        {route === "/charter" && <Chartering />}
        {route === "/fuel" && <Fuel />}
        {route === "/finance" && <Finance />}
        {route === "/docs" && <Docs />}
        {route === "/port" && <Port />}
        {route === "/clients" && <Crm />}
        {route === "/alerts" && <Notifications />}
        {route === "/hse" && <Hse />}
        {route === "/analytics" && <Analytics />}
      </main>
    </div>
  );
}