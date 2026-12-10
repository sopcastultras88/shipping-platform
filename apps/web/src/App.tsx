import { useEffect, useState } from "react";
import { api, getSession, setSession, type Session } from "./api";
import Voyages from "./pages/Voyages";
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
  { email: "admin@demo.shipping", name: "Админ Демо", role: "администратор" },
  { email: "ops@demo.shipping", name: "Оператор Демо", role: "оператор рейсов" },
  { email: "captain@demo.shipping", name: "Капитан Демо", role: "капитан" }
];

export default function App() {
  const [session, setS] = useState<Session | null>(getSession());
  const [route, setRoute] = useState<string>(location.hash.replace("#", "") || "/voyages");
  useEffect(() => {
    const preselect = new URLSearchParams(location.search).get("as");
    if (preselect && !getSession()) {
      const s: Session = { tenantCode: new URLSearchParams(location.search).get("tenant") ?? "demo", email: preselect, name: preselect };
      setSession(s); setS(s);
    }
    const on = () => setRoute(location.hash.replace("#", "") || "/voyages");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (p: string) => { location.hash = p; };
  async function login(email: string) {
    const me = await api<{ fullName: string }>("/api/core/me", { headers: { "x-tenant-code": "demo", "x-user-email": email } });
    const s: Session = { tenantCode: "demo", email, name: me.fullName };
    setSession(s); setS(s); go("/voyages");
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
  const isVoyage = route.startsWith("/voyages/") && parts.length === 3;
  return (
    <div className="shell">
      <header className="top">
        <div className="brand" onClick={() => go("/voyages")}>Shipping Platform</div>
        <nav>
          <a href="#/voyages" className={route.startsWith("/voyages") ? "active" : ""}>Рейсы</a>
          <a href="#/vessels" className={route.startsWith("/vessels") ? "active" : ""}>Флот</a>
          <a href="#/fleet" className={route.startsWith("/fleet") ? "active" : ""}>Техэксплуатация</a>
          <a href="#/procurement" className={route.startsWith("/procurement") ? "active" : ""}>Снабжение</a>
          <a href="#/crew" className={route.startsWith("/crew") ? "active" : ""}>Экипаж</a>
          <a href="#/charter" className={route.startsWith("/charter") ? "active" : ""}>Чартеринг</a>
          <a href="#/finance" className={route.startsWith("/finance") ? "active" : ""}>Финансы</a>
          <a href="#/docs" className={route.startsWith("/docs") ? "active" : ""}>Документы</a>
          <a href="#/port" className={route.startsWith("/port") ? "active" : ""}>Порт</a>
          <a href="#/clients" className={route.startsWith("/clients") ? "active" : ""}>Клиенты</a>
          <a href="#/alerts" className={route.startsWith("/alerts") ? "active" : ""}>Уведомления</a>
          <a href="#/hse" className={route.startsWith("/hse") ? "active" : ""}>HSE</a>
          <a href="#/analytics" className={route.startsWith("/analytics") ? "active" : ""}>Аналитика</a>
        </nav>
        <div className="who">
          <span>{session.name}</span>
          <button className="link" onClick={() => { setSession(null); setS(null); }}>Выйти</button>
        </div>
      </header>
      <main className="page">
        {isVoyage && <VoyageDetail id={parts[2]} onBack={() => go("/voyages")} />}
        {route === "/voyages" && <Voyages onOpen={(id) => go("/voyages/" + id)} />}
        {route === "/vessels" && <Vessels />}
        {route === "/fleet" && <FleetTech />}
        {route === "/procurement" && <Procurement />}
        {route === "/crew" && <Crew />}
        {route === "/charter" && <Chartering />}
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