"use client";

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Building2, CalendarDays, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleDollarSign, ClipboardList, Download, FileText,
  Gauge, LayoutDashboard, LogOut, MapPin, Moon, Package, Phone, Plus, Route, Search,
  Settings, ShieldCheck, Sparkles, Star, Sun, Truck, Upload, UserRound, Users, X,
} from "lucide-react";
import {
  AppState, Company, Load, LoadStatus, STATUS_META, addDays, iso, mondayOf, money,
} from "@/lib/data";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import {
  WorkspaceInfo, addDocumentRow, createWorkspace, fetchBoard, fetchWorkspaces,
  saveLoadRow, seedSampleData, subscribeBoard, updateCompanyFee,
} from "@/lib/db";
import type { User } from "@supabase/supabase-js";

type View = "whiteboard" | "loads" | "drivers" | "trucks" | "companies" | "reports" | "documents" | "settings";
const NAV: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "whiteboard", label: "Whiteboard", icon: LayoutDashboard },
  { id: "loads", label: "Loads", icon: Package },
  { id: "drivers", label: "Drivers", icon: Users },
  { id: "trucks", label: "Trucks", icon: Truck },
  { id: "companies", label: "Companies", icon: Building2 },
  { id: "reports", label: "Reports", icon: Gauge },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EMPTY_STATE: AppState = { companies: [], drivers: [], trucks: [], loads: [], documents: [] };

function Pill({ status }: { status: LoadStatus }) {
  const m = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-bold whitespace-nowrap ${m.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />{m.label}
    </span>
  );
}
function Avatar({ initials, color, size = 36 }: { initials: string; color: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-[#FFFFFF]"
      style={{ width: size, height: size, background: color, fontSize: size * 0.36 }}
    >{initials}</span>
  );
}
const fmtDay = (isoDate: string) =>
  new Date(isoDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function Page() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-[15px] font-bold text-[var(--muted)]">Loading your whiteboard…</div>}>
      <Home />
    </Suspense>
  );
}

function Home() {
  const [state, setState] = useState<AppState>(EMPTY_STATE);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [needsWorkspace, setNeedsWorkspace] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [view, setView] = useState<View>("whiteboard");
  const [companyFilter, setCompanyFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<null | { mode: "add" | "edit" | "assign"; load?: Load; driverId?: string; date?: string }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [companyMenu, setCompanyMenu] = useState(false);
  const [aiQuery, setAiQuery] = useState("");
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const theme = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("dispatchboard-theme", onChange);
      return () => window.removeEventListener("dispatchboard-theme", onChange);
    },
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark") as "dark" | "light",
    () => "dark" as const
  );
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("dispatchboard-theme", next); } catch { /* private mode */ }
    window.dispatchEvent(new Event("dispatchboard-theme"));
  };
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- auth session ----
  useEffect(() => {
    if (!supabaseConfigured) { setAuthReady(true); return; }
    const db = supabase();
    db.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });
    const { data: sub } = db.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
      if (!session) { setWorkspace(null); setNeedsWorkspace(false); setState(EMPTY_STATE); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- workspace + board load + realtime ----
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const spaces = await fetchWorkspaces();
        if (cancelled) return;
        if (spaces.length === 0) { setNeedsWorkspace(true); return; }
        setNeedsWorkspace(false);
        setWorkspace(spaces[0]);
        setState(await fetchBoard(spaces[0].id));
        setBoardError(null);
      } catch (e) {
        if (!cancelled) setBoardError(e instanceof Error ? e.message : "Could not load the board");
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (!workspace) return;
    return subscribeBoard(workspace.id, () => {
      fetchBoard(workspace.id).then(setState).catch(() => { /* keep current board */ });
    });
  }, [workspace]);

  const reloadBoard = async (wsId: string) => {
    setState(await fetchBoard(wsId));
  };

  const seedSample = async () => {
    if (!workspace || seeding) return;
    setSeeding(true);
    try {
      await seedSampleData(workspace.id);
      await reloadBoard(workspace.id);
      showToast("Sample companies, trucks and loads added");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Could not add sample data");
    } finally {
      setSeeding(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };

  const company = (id: string) => state.companies.find((c) => c.id === id);
  const driver = (id: string | null) => state.drivers.find((d) => d.id === id);
  const truck = (id: string | null) => state.trucks.find((t) => t.id === id);

  const weekStart = useMemo(() => addDays(mondayOf(new Date()), weekOffset * 7), [weekOffset]);
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => iso(addDays(weekStart, i))), [weekStart]);
  const todayIso = iso(new Date());

  const matches = (l: Load) => {
    if (companyFilter !== "all" && l.companyId !== companyFilter) return false;
    if (statusFilter !== "all" && l.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const hay = `${l.ref} ${l.origin} ${l.destination} ${l.broker} ${driver(l.driverId)?.name ?? ""} ${company(l.companyId)?.name ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };
  const weekLoads = state.loads.filter((l) => weekDates.includes(l.pickupDate) && matches(l));
  const pendingLoads = state.loads.filter((l) => l.status === "pending" && (companyFilter === "all" || l.companyId === companyFilter));
  const revenue = weekLoads.filter((l) => l.status !== "pending").reduce((s, l) => s + l.rate, 0);
  const activeLoads = weekLoads.filter((l) => l.status === "booked" || l.status === "in_transit" || l.status === "issue").length;
  const availableTrucks = state.trucks.filter((t) => t.status === "available" && (companyFilter === "all" || t.companyId === companyFilter)).length;
  const selected = state.loads.find((l) => l.id === selectedId) ?? null;
  const visibleDrivers = state.drivers.filter((d) => companyFilter === "all" || d.companyId === companyFilter);

  const alerts = useMemo(() => {
    const out: { tone: "red" | "amber"; title: string; sub: string }[] = [];
    state.trucks.forEach((t) => {
      const days = Math.round((new Date(t.insuranceExpiry).getTime() - Date.now()) / 86400000);
      if (days <= 14) out.push({ tone: days <= 3 ? "red" : "amber", title: `Insurance expiring — ${t.unit}`, sub: `${company(t.companyId)?.name} · expires ${fmtDay(t.insuranceExpiry)} (${days}d left)` });
    });
    state.loads.filter((l) => l.status === "issue").forEach((l) =>
      out.push({ tone: "red", title: `Issue on ${l.ref}`, sub: `${l.origin} → ${l.destination} · ${l.notes || "Needs attention"}` }));
    state.drivers.forEach((d) => {
      const days = Math.round((new Date(d.medicalExpiry).getTime() - Date.now()) / 86400000);
      if (days <= 21) out.push({ tone: "amber", title: `Medical card — ${d.name}`, sub: `Expires ${fmtDay(d.medicalExpiry)} (${days}d left)` });
    });
    return out.slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // ---- actions (optimistic UI + Supabase write; realtime syncs other users) ----
  const persistLoad = (load: Load) => {
    if (!workspace) return;
    saveLoadRow(workspace.id, load).catch((e) =>
      showToast(e instanceof Error ? `Save failed: ${e.message}` : "Save failed"));
  };

  const updateLoad = (id: string, patch: Partial<Load>, activity?: string) => {
    const current = state.loads.find((l) => l.id === id);
    if (!current) return;
    const next: Load = {
      ...current, ...patch,
      activity: activity ? [...current.activity, { at: "Now", text: activity }] : current.activity,
    };
    setState((s) => ({ ...s, loads: s.loads.map((l) => (l.id === id ? next : l)) }));
    persistLoad(next);
  };

  const saveLoad = (load: Load, isNew: boolean) => {
    setState((s) => ({ ...s, loads: isNew ? [load, ...s.loads] : s.loads.map((l) => (l.id === load.id ? load : l)) }));
    setModal(null);
    persistLoad(load);
    showToast(isNew ? `Load ${load.ref} added to the board` : `Load ${load.ref} updated`);
  };

  const openAddLoad = (preset?: { driverId?: string; date?: string }) => {
    if (state.companies.length === 0) {
      showToast("Add sample data first, or create a company");
      return;
    }
    setModal({ mode: "add", ...preset });
  };

  const askAi = (q: string) => {
    const query = q.trim();
    if (!query) return;
    setAiQuery(query);
    const pending = state.loads.filter((l) => l.status === "pending");
    const best = [...state.loads].filter((l) => l.miles > 0).sort((a, b) => b.rate / b.miles - a.rate / a.miles)[0];
    const avail = state.drivers.filter((d) => d.status === "available").map((d) => d.name).join(", ");
    setAiAnswer(
      `This week: ${money(revenue)} booked revenue across ${weekLoads.length} loads. ` +
      `${pending.length} loads still need a driver (${pending.map((l) => `${l.origin} → ${l.destination} ${money(l.rate)}`).join("; ")}). ` +
      `Available drivers right now: ${avail || "none"}.` +
      (best ? ` Best paying lane on the board: ${best.origin} → ${best.destination} at $${(best.rate / best.miles).toFixed(2)}/mi.` : " No loads on the board yet.")
    );
  };

  const exportCsv = () => {
    const rows = [["Ref", "Company", "Driver", "Truck", "Origin", "Destination", "Pickup", "Rate", "Miles", "$/Mile", "Broker", "Status"]];
    state.loads.forEach((l) => rows.push([
      l.ref, company(l.companyId)?.name ?? "", driver(l.driverId)?.name ?? "Unassigned", truck(l.truckId)?.unit ?? "",
      l.origin, l.destination, `${l.pickupDate} ${l.pickupTime}`, String(l.rate), String(l.miles),
      (l.rate / Math.max(l.miles, 1)).toFixed(2), l.broker, STATUS_META[l.status].label,
    ]));
    const csv = rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "dispatchboard-loads.csv"; a.click();
    URL.revokeObjectURL(url);
    showToast("Loads exported as CSV");
  };

  const navCount = (id: View) =>
    id === "loads" ? state.loads.filter((l) => l.status === "pending").length
    : id === "documents" ? state.documents.filter((d) => d.status === "expiring" || d.status === "missing").length
    : id === "trucks" ? availableTrucks
    : 0;

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] || "Dispatcher";
  const initials = displayName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "D";

  if (!authReady) {
    return <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] text-[15px] font-bold text-[var(--muted)]">Loading your whiteboard…</div>;
  }
  if (!supabaseConfigured) {
    return (
      <AuthShell title="Backend not configured">
        <p className="text-[14.5px] leading-relaxed font-semibold text-[var(--muted)]">
          Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then restart the app.
        </p>
      </AuthShell>
    );
  }
  if (!user) return <AuthScreen />;
  if (needsWorkspace) {
    return (
      <WorkspaceSetup
        onCreated={async (wsId, name) => {
          setNeedsWorkspace(false);
          setWorkspace({ id: wsId, name, role: "admin" });
          await reloadBoard(wsId);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--ink)]">
      <div className="mx-auto flex max-w-[1600px]">
        {/* ---------- Sidebar ---------- */}
        <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-[var(--hover)] bg-[var(--sidebar)] px-3.5 py-5 lg:flex">
          <div className="flex items-center gap-2.5 px-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-[9px] bg-[#FF4D2E] text-[#FFFFFF]">
              <Route size={20} />
            </span>
            <div>
              <p className="text-[18px] leading-tight font-bold tracking-tight">DispatchBoard</p>
              <p className="text-[12px] font-semibold whitespace-nowrap text-[var(--muted)]">One whiteboard. Every load.</p>
            </div>
          </div>

          {/* company switcher */}
          <div className="relative mt-5">
            <button
              onClick={() => setCompanyMenu((v) => !v)}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--raised)] px-3.5 py-3 text-left shadow-sm transition hover:border-[var(--border-strong)]"
              aria-haspopup="listbox" aria-expanded={companyMenu}
            >
              {companyFilter === "all"
                ? <span className="flex -space-x-1.5">{state.companies.slice(0, 3).map((c) => <span key={c.id} className="h-3.5 w-3.5 rounded-full border-2 border-[var(--card)]" style={{ background: c.color }} />)}</span>
                : <span className="h-3 w-3 rounded-full" style={{ background: company(companyFilter)?.color }} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold">{companyFilter === "all" ? "All Companies" : company(companyFilter)?.name}</span>
                <span className="block text-[12px] font-semibold whitespace-nowrap text-[var(--muted)]">{state.companies.length} companies · {state.trucks.length} trucks</span>
              </span>
              <ChevronDown size={16} className="text-[var(--muted)]" />
            </button>
            {companyMenu && (
              <div className="pop absolute inset-x-0 top-full z-40 mt-2 rounded-xl border border-[var(--border)] bg-[var(--raised)] p-1.5 shadow-xl shadow-black/50" role="listbox">
                <button onClick={() => { setCompanyFilter("all"); setCompanyMenu(false); }} className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-bold hover:bg-[var(--hover)]">
                  <Building2 size={15} className="text-[var(--accent-text)]" /> All Companies
                  <span className="ml-auto text-[12.5px] font-bold text-[var(--muted)]">{state.loads.length} loads</span>
                </button>
                {state.companies.map((c) => (
                  <button key={c.id} onClick={() => { setCompanyFilter(c.id); setCompanyMenu(false); }} className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-bold hover:bg-[var(--hover)]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto text-[12.5px] font-bold text-[var(--muted)]">{state.loads.filter((l) => l.companyId === c.id).length} loads</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <nav className="mt-4 flex flex-col gap-1" aria-label="Main">
            {NAV.map(({ id, label, icon: Icon }) => {
              const active = view === id;
              const count = navCount(id);
              return (
                <button
                  key={id}
                  onClick={() => setView(id)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-semibold transition ${
                    active ? "bg-[var(--accent-tint)] text-[var(--accent-text)]" : "text-[var(--text-3)] hover:bg-[var(--hover-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Icon size={16} strokeWidth={active ? 2.2 : 1.8} />
                  {label}
                  {count > 0 && (
                    <span className={`ml-auto rounded-full px-2 py-0.5 text-[12.5px] font-bold ${active ? "bg-[#FF4D2E]/20 text-[var(--accent-text)]" : "bg-[var(--chip)] text-[var(--muted)]"}`}>{count}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* dark promo card */}
          <div className="relative mt-auto overflow-hidden rounded-xl border border-[#FF4D2E]/35 bg-[var(--card)] p-4">
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-tint)] px-2.5 py-1 text-[12.5px] font-bold text-[var(--accent-text)]"><Sparkles size={12} /> Dispatch AI</span>
              <p className="mt-3 text-[16px] leading-snug font-bold text-[var(--ink)]">Never leave a truck empty again</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">AI matches pending loads to your closest available driver.</p>
              <button onClick={() => askAi("Which pending loads need a driver?")} className="mt-3.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF4D2E] px-3.5 py-2 text-[13px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
                Try it now <ArrowRight size={13} />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2.5 rounded-xl px-2 py-2">
            <Avatar initials={initials} color="#E64A2E" size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-bold">{displayName}</p>
              <p className="truncate text-[12.5px] font-semibold text-[var(--muted)]">{workspace?.name ?? "Dispatch Manager"}</p>
            </div>
            <button aria-label="Log out" onClick={() => void supabase().auth.signOut()}
              className="cursor-pointer rounded-full p-2 text-[var(--muted)] transition hover:bg-[var(--hover)] hover:text-[var(--ink)]"><LogOut size={17} /></button>
          </div>
        </aside>

        {/* ---------- Main ---------- */}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:py-6">
          {/* mobile top bar */}
          <div className="mb-4 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-[#FF4D2E] text-[#FFFFFF]"><Route size={18} /></span>
            <p className="text-[17px] font-bold">DispatchBoard</p>
            <select
              aria-label="Company filter" value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}
              className="ml-auto max-w-[46vw] cursor-pointer truncate rounded-full border border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-[13px] font-bold"
            >
              <option value="all">All Companies</option>
              {state.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <nav className="mb-5 flex gap-1.5 overflow-x-auto pb-1 lg:hidden" aria-label="Main mobile">
            {NAV.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setView(id)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] font-bold ${view === id ? "bg-[var(--accent-tint)] text-[var(--accent-text)]" : "border border-[var(--border)] bg-[var(--raised)] text-[var(--text-3)]"}`}>
                <Icon size={15} />{label}
              </button>
            ))}
          </nav>

          {/* header */}
          <header className="rise">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[var(--ink)] sm:text-[28px]">
                  Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, {displayName.split(" ")[0]} —{" "}
                  <span className="text-[var(--accent-text)]">your board is moving</span>
                </h1>
                <p className="mt-1 text-[14px] font-semibold text-[var(--muted)]">
                  {companyFilter === "all" ? "All companies" : company(companyFilter)?.name} · Week of {fmtDay(weekDates[0])} – {fmtDay(weekDates[6])} · {activeLoads} active loads
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="relative hidden sm:block">
                  <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search loads, drivers…"
                    className="w-[210px] rounded-lg border border-[var(--border)] bg-[var(--raised)] py-2.5 pr-4 pl-10 text-[14px] font-semibold shadow-sm transition focus:w-[260px] focus:border-[var(--border-strong)] xl:w-[250px]"
                  />
                </label>
                <button aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={toggleTheme}
                  className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] p-2.5 shadow-sm transition hover:border-[var(--border-strong)]">
                  {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
                </button>
                <button aria-label="Notifications" onClick={() => showToast(`${alerts.length} alerts need attention`)}
                  className="relative cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] p-2.5 shadow-sm transition hover:border-[var(--border-strong)]">
                  <Bell size={18} />
                  {alerts.length > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-500 px-1 text-[11.5px] font-bold text-[#FFFFFF]">{alerts.length}</span>}
                </button>
                <button onClick={() => openAddLoad()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF4D2E] px-4 py-2.5 text-[14px] font-bold text-[#1C0A05] shadow-lg shadow-black/40 transition hover:bg-[#FF5F42]">
                  <Plus size={16} /> Add Load
                </button>
              </div>
            </div>

            {/* AI prompt bar */}
            <div className="mt-5">
              <form
                className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--inset)] px-3.5 py-1 transition focus-within:border-[var(--border-strong)]"
                onSubmit={(e) => { e.preventDefault(); askAi(aiQuery); }}
              >
                <Sparkles size={18} className="shrink-0 text-[var(--accent-text)]" />
                <input
                  value={aiQuery} onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="Ask Dispatch AI — e.g. which loads still need a driver?"
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] font-semibold placeholder:text-[var(--faint)]"
                  aria-label="Ask Dispatch AI"
                />
                <button type="submit" className="shrink-0 cursor-pointer rounded-full bg-[#FF4D2E] px-4 py-2 text-[13px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">Ask AI</button>
              </form>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {["Which loads need a driver?", "Best paying lane this week?", "Who is available right now?"].map((chip) => (
                <button key={chip} onClick={() => askAi(chip)}
                  className="cursor-pointer rounded-full border border-[var(--border-mid)] bg-[var(--card)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--text-2)] transition hover:border-[#FF4D2E]/50 hover:text-[var(--ink)]">
                  {chip}
                </button>
              ))}
            </div>
            {aiAnswer && (
              <div className="pop card mt-3 flex gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-tint)] text-[var(--accent-text)]"><Sparkles size={16} /></span>
                <p className="flex-1 text-[14.5px] leading-relaxed font-semibold text-[var(--text-2)]">{aiAnswer}</p>
                <button aria-label="Dismiss AI answer" onClick={() => setAiAnswer(null)} className="h-fit cursor-pointer rounded-full p-1 text-[var(--muted)] hover:bg-[var(--hover)]"><X size={16} /></button>
              </div>
            )}
            <label className="relative mt-4 block sm:hidden">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search loads, drivers…"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--raised)] py-2.5 pr-4 pl-10 text-[14px] font-semibold shadow-sm" />
            </label>
          </header>

          {boardError && (
            <div className="mt-5 rounded-xl border border-red-500/30 bg-[var(--red-tint)] px-4 py-3 text-[14px] font-semibold text-[var(--red)]">
              Could not load your board: {boardError}
            </div>
          )}
          {workspace && state.companies.length === 0 && !boardError && (
            <div className="card mt-5 flex flex-wrap items-center gap-3 p-5">
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-bold">Your board is empty</p>
                <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">
                  Add sample companies, trucks, drivers and loads to see the whiteboard working, then replace them with your real fleet.
                </p>
              </div>
              <button onClick={() => void seedSample()} disabled={seeding}
                className="cursor-pointer rounded-full bg-[#FF4D2E] px-5 py-2.5 text-[14px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42] disabled:cursor-not-allowed disabled:opacity-50">
                {seeding ? "Adding…" : "Add sample data"}
              </button>
            </div>
          )}

          {view === "whiteboard" && (
            <section className="rise mt-6" style={{ animationDelay: ".06s" }}>
              {/* KPI row — reference style: label, icon chip, big number, delta */}
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {[
                  { label: "Active Loads", value: String(activeLoads), delta: `${weekLoads.length} loads`, sub: "this week", up: true, icon: Package, chip: "bg-[var(--blue-tint)] text-[var(--blue)]" },
                  { label: "Revenue This Week", value: money(revenue), delta: "Booked", sub: "+ delivered", up: true, icon: CircleDollarSign, chip: "bg-[var(--green-tint)] text-[var(--green)]" },
                  { label: "Available Trucks", value: String(availableTrucks), delta: `of ${state.trucks.length}`, sub: "in fleet", up: true, icon: Truck, chip: "bg-[var(--accent-tint)] text-[var(--accent-text)]" },
                  { label: "On-Time", value: "96%", delta: "+1.2%", sub: "vs target", up: true, icon: ShieldCheck, chip: "bg-[var(--green-tint)] text-[var(--green)]" },
                  { label: "Pending Loads", value: String(pendingLoads.length), delta: pendingLoads.length ? "Need driver" : "All assigned", sub: "", up: !pendingLoads.length, icon: ClipboardList, chip: "bg-[var(--amber-tint)] text-[var(--amber)]" },
                ].map((k, i) => (
                  <div key={k.label} className={`card px-4 py-4 ${i === 4 ? "max-xl:hidden" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-semibold text-[var(--muted)]">{k.label}</p>
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${k.chip}`}><k.icon size={13} /></span>
                    </div>
                    <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight text-[var(--ink)]">{k.value}</p>
                    <p className="mt-2 flex items-center gap-1 text-[13px] font-semibold">
                      <span className={`inline-flex items-center gap-0.5 ${k.up ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
                        {k.up ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{k.delta}
                      </span>
                      <span className="text-[var(--faint)]">{k.sub}</span>
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--inset)] px-4 py-2.5 text-[13.5px] font-medium text-[var(--text-2)]">
                <Sparkles size={14} className="shrink-0 text-[var(--accent-text)]" />
                <span>
                  AI insight: {pendingLoads.length > 0
                    ? `${pendingLoads[0].origin} → ${pendingLoads[0].destination} (${money(pendingLoads[0].rate)}) is still unassigned — ${state.drivers.find((d) => d.status === "available")?.name ?? "an available driver"} can cover it.`
                    : "Every load this week has a driver. Board is clean."}
                </span>
              </div>

              {/* board toolbar */}
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <h2 className="text-[20px] font-bold tracking-tight">Weekly Whiteboard</h2>
                <span className="hidden text-[13.5px] font-semibold text-[var(--muted)] sm:inline">Driver &amp; truck assignments</span>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
                    className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2 text-[13.5px] font-bold shadow-sm">
                    <option value="all">Status: All</option>
                    {(Object.keys(STATUS_META) as LoadStatus[]).map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                  </select>
                  <div className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--raised)] p-1 shadow-sm">
                    <button aria-label="Previous week" onClick={() => setWeekOffset((w) => w - 1)} className="cursor-pointer rounded-full p-1.5 transition hover:bg-[var(--hover)]"><ChevronLeft size={16} /></button>
                    <button onClick={() => setWeekOffset(0)} className="cursor-pointer rounded-full px-2.5 py-1 text-[13.5px] font-bold transition hover:bg-[var(--hover)]">
                      <CalendarDays size={13} className="mr-1 inline" />{fmtDay(weekDates[0])} – {fmtDay(weekDates[6])}
                    </button>
                    <button aria-label="Next week" onClick={() => setWeekOffset((w) => w + 1)} className="cursor-pointer rounded-full p-1.5 transition hover:bg-[var(--hover)]"><ChevronRight size={16} /></button>
                  </div>
                </div>
              </div>

              <div className="mt-3 grid items-start gap-4 min-[1500px]:grid-cols-[minmax(0,1fr)_300px]">
                {/* weekly grid */}
                <div className="card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[960px] table-fixed border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-soft)] bg-[var(--inset)]">
                          <th className="w-[205px] px-4 py-3.5 text-left text-[12.5px] font-bold tracking-wide text-[var(--muted)] uppercase">Driver / Truck</th>
                          {weekDates.map((date, i) => (
                            <th key={date} className="px-2 py-3 text-left">
                              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold ${date === todayIso ? "bg-[#FF4D2E] text-[#1C0A05]" : "text-[var(--text-2)]"}`}>
                                {DAYS[i]} · {fmtDay(date)}{date === todayIso ? " · Today" : ""}
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleDrivers.map((drv) => {
                          const comp = company(drv.companyId);
                          const trk = truck(drv.truckId);
                          return (
                            <tr key={drv.id} className="border-b border-[var(--border-faint)] last:border-0">
                              <td className="px-4 py-3.5 align-top">
                                <div className="flex items-center gap-2.5">
                                  <Avatar initials={drv.initials} color={comp?.color ?? "#E64A2E"} />
                                  <div className="min-w-0">
                                    <p className="truncate text-[14px] font-bold">{drv.name}</p>
                                    <p className="flex items-center gap-1 text-[13px] font-semibold text-[var(--muted)]">
                                      <span className="h-2 w-2 rounded-full" style={{ background: comp?.color }} />
                                      {trk?.unit} · {trk?.equipment}
                                    </p>
                                    <p className="truncate text-[12.5px] font-semibold text-[var(--faint)]">{comp?.name}</p>
                                  </div>
                                </div>
                              </td>
                              {weekDates.map((date) => {
                                const cell = weekLoads.filter((l) => l.driverId === drv.id && l.pickupDate === date);
                                return (
                                  <td key={date} className={`px-2 py-2.5 align-top ${date === todayIso ? "bg-[#FF4D2E]/[0.045]" : ""}`}>
                                    <div className="flex min-h-[86px] flex-col gap-2">
                                      {cell.map((l) => (
                                        <button key={l.id} onClick={() => setSelectedId(l.id)}
                                          className={`cursor-pointer rounded-xl border p-2.5 text-left shadow-sm transition hover:-translate-y-px hover:shadow-md ${STATUS_META[l.status].card}`}>
                                          <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                            <Pill status={l.status} />
                                            <span className="shrink-0 text-[13px] font-bold">{money(l.rate)}</span>
                                          </span>
                                          <span className="mt-1.5 block text-[13px] leading-snug font-bold">
                                            {l.origin.split(",")[0]} → {l.destination.split(",")[0]}
                                          </span>
                                          <span className="mt-0.5 block text-[12.5px] font-semibold text-[var(--muted)]">
                                            Pickup {l.pickupTime} · {l.broker}
                                          </span>
                                        </button>
                                      ))}
                                      {cell.length === 0 && (
                                        <button
                                          onClick={() => openAddLoad({ driverId: drv.id, date })}
                                          aria-label={`Add load for ${drv.name} on ${fmtDay(date)}`}
                                          className="flex min-h-[86px] cursor-pointer items-center justify-center rounded-xl border border-dashed border-[var(--border-mid)] text-[13px] font-bold text-[var(--faint-2)] transition hover:border-[#FF4D2E] hover:bg-[var(--hover)] hover:text-[var(--accent-text)]"
                                        >
                                          <Plus size={13} className="mr-1" /> Add load
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                        {visibleDrivers.length === 0 && (
                          <tr><td colSpan={8} className="px-4 py-10 text-center text-[14px] font-semibold text-[var(--muted)]">No drivers for this company yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* right rail */}
                <div className="grid gap-4 md:grid-cols-2 min-[1500px]:grid-cols-1">
                  <div className="card p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[16px] font-bold">Pending Loads</h3>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12.5px] font-bold text-amber-700">{pendingLoads.length}</span>
                    </div>
                    <div className="mt-3 flex flex-col gap-2.5">
                      {pendingLoads.map((l) => (
                        <div key={l.id} className="rounded-xl border border-[var(--border-soft)] bg-[var(--inset)] p-3">
                          <button onClick={() => setSelectedId(l.id)} className="w-full cursor-pointer text-left">
                            <p className="text-[12.5px] font-bold text-[var(--faint)]">{l.ref} · {company(l.companyId)?.name}</p>
                            <p className="mt-0.5 text-[14px] font-bold">{l.origin} → {l.destination}</p>
                            <p className="mt-0.5 text-[13px] font-semibold text-[var(--muted)]">{money(l.rate)} · {l.miles} mi · Pickup {fmtDay(l.pickupDate)} {l.pickupTime}</p>
                          </button>
                          <button onClick={() => setModal({ mode: "assign", load: l })}
                            className="mt-2.5 w-full cursor-pointer rounded-full bg-[#FF4D2E] py-2 text-[13px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
                            Assign driver
                          </button>
                        </div>
                      ))}
                      {pendingLoads.length === 0 && <p className="py-3 text-center text-[13.5px] font-semibold text-[var(--muted)]">All loads assigned. Nice work.</p>}
                    </div>
                  </div>

                  <div className="card p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[16px] font-bold">Alerts</h3>
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[12.5px] font-bold text-rose-700">{alerts.length}</span>
                    </div>
                    <div className="mt-3 flex flex-col gap-2.5">
                      {alerts.map((a, i) => (
                        <div key={i} className={`flex gap-2.5 rounded-xl border p-3 ${a.tone === "red" ? "border-red-500/30 bg-[var(--red-tint)]" : "border-amber-500/30 bg-[var(--amber-tint)]"}`}>
                          <AlertTriangle size={16} className={`mt-0.5 shrink-0 ${a.tone === "red" ? "text-[var(--red)]" : "text-[var(--amber)]"}`} />
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-bold">{a.title}</p>
                            <p className="text-[13px] leading-snug font-semibold text-[var(--muted)]">{a.sub}</p>
                          </div>
                        </div>
                      ))}
                      {alerts.length === 0 && <p className="py-3 text-center text-[13.5px] font-semibold text-[var(--muted)]">No alerts right now.</p>}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {view === "loads" && (
            <LoadsView
              loads={state.loads.filter(matches)}
              company={company} driverName={(id) => driver(id)?.name ?? "Unassigned"}
              truckUnit={(id) => truck(id)?.unit ?? "—"}
              onOpen={setSelectedId}
              onAdd={() => openAddLoad()}
              onExport={exportCsv}
            />
          )}

          {view === "drivers" && (
            <section className="rise mt-6">
              <h2 className="text-[20px] font-bold tracking-tight">Drivers</h2>
              <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">{visibleDrivers.length} drivers across {companyFilter === "all" ? "all companies" : company(companyFilter)?.name}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visibleDrivers.map((drv) => {
                  const comp = company(drv.companyId);
                  const myLoads = state.loads.filter((l) => l.driverId === drv.id && weekDates.includes(l.pickupDate));
                  const rev = myLoads.reduce((s, l) => s + l.rate, 0);
                  const medDays = Math.round((new Date(drv.medicalExpiry).getTime() - Date.now()) / 86400000);
                  return (
                    <article key={drv.id} className="card p-5">
                      <div className="flex items-start gap-3">
                        <Avatar initials={drv.initials} color={comp?.color ?? "#E64A2E"} size={46} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[16px] font-bold">{drv.name}</p>
                          <p className="flex items-center gap-1 text-[13px] font-semibold text-[var(--muted)]">
                            <span className="h-2 w-2 rounded-full" style={{ background: comp?.color }} />{comp?.name}
                          </p>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold ${
                          drv.status === "driving" ? "bg-[var(--amber-tint)] text-[var(--amber)]" : drv.status === "available" ? "bg-[var(--green-tint)] text-[var(--green)]" : "bg-[var(--zinc-tint)] text-[var(--zinc)]"}`}>
                          {drv.status === "home_time" ? "Home time" : drv.status === "off_duty" ? "Off duty" : drv.status[0].toUpperCase() + drv.status.slice(1)}
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-3 divide-x divide-[var(--border-soft)] rounded-xl bg-[var(--inset)] py-3 text-center">
                        <div><p className="text-[17px] font-bold">{money(rev)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">This week</p></div>
                        <div><p className="text-[17px] font-bold">{myLoads.length}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Loads</p></div>
                        <div><p className="flex items-center justify-center gap-1 text-[17px] font-bold"><Star size={13} className="fill-amber-400 text-[var(--amber)]" />{drv.rating.toFixed(1)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Rating</p></div>
                      </div>
                      <dl className="mt-4 space-y-1.5 text-[13.5px] font-semibold text-[var(--text-2)]">
                        <div className="flex justify-between"><dt className="text-[var(--faint)]">Truck</dt><dd className="font-bold">{truck(drv.truckId)?.unit} · {truck(drv.truckId)?.equipment}</dd></div>
                        <div className="flex justify-between"><dt className="text-[var(--faint)]">Home base</dt><dd className="font-bold">{drv.homeBase}</dd></div>
                        <div className="flex justify-between"><dt className="text-[var(--faint)]">Phone</dt><dd className="font-bold">{drv.phone}</dd></div>
                        <div className="flex justify-between">
                          <dt className="text-[var(--faint)]">Medical card</dt>
                          <dd className={`font-bold ${medDays <= 21 ? "text-[var(--red)]" : ""}`}>{fmtDay(drv.medicalExpiry)}{medDays <= 21 ? ` (${medDays}d!)` : ""}</dd>
                        </div>
                      </dl>
                      <button onClick={() => openAddLoad({ driverId: drv.id })}
                        className="mt-4 w-full cursor-pointer rounded-full border border-[var(--border)] py-2.5 text-[13.5px] font-bold transition hover:border-[var(--border-strong)] hover:bg-[var(--hover)]">
                        Book a load for {drv.name.split(" ")[0]}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {view === "trucks" && (
            <section className="rise mt-6">
              <h2 className="text-[20px] font-bold tracking-tight">Trucks</h2>
              <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">{availableTrucks} available · {state.trucks.filter((t) => t.status === "on_load").length} on load · {state.trucks.filter((t) => t.status === "maintenance").length} in maintenance</p>
              <div className="card mt-4 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead><tr className="border-b border-[var(--border-soft)] bg-[var(--inset)] text-[12.5px] font-bold tracking-wide text-[var(--muted)] uppercase">
                      <th className="px-5 py-3.5">Unit</th><th className="px-3 py-3.5">Company</th><th className="px-3 py-3.5">Equipment</th>
                      <th className="px-3 py-3.5">Status</th><th className="px-3 py-3.5">Location</th><th className="px-3 py-3.5">Driver</th>
                      <th className="px-3 py-3.5">Week revenue</th><th className="px-5 py-3.5">Insurance</th>
                    </tr></thead>
                    <tbody>
                      {state.trucks.filter((t) => companyFilter === "all" || t.companyId === companyFilter).map((t) => {
                        const drv = state.drivers.find((d) => d.truckId === t.id);
                        const rev = state.loads.filter((l) => l.truckId === t.id && weekDates.includes(l.pickupDate)).reduce((s, l) => s + l.rate, 0);
                        const insDays = Math.round((new Date(t.insuranceExpiry).getTime() - Date.now()) / 86400000);
                        return (
                          <tr key={t.id} className="border-b border-[var(--border-faint)] text-[14px] font-semibold transition last:border-0 hover:bg-[var(--hover-soft)]">
                            <td className="px-5 py-3.5"><span className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--chip)] text-[var(--accent-text)]"><Truck size={17} /></span><span><span className="block font-bold">{t.unit}</span><span className="block text-[12.5px] text-[var(--faint)]">{t.year} {t.make}</span></span></span></td>
                            <td className="px-3 py-3.5"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: company(t.companyId)?.color }} />{company(t.companyId)?.name}</span></td>
                            <td className="px-3 py-3.5">{t.equipment}</td>
                            <td className="px-3 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold ${t.status === "available" ? "bg-[var(--green-tint)] text-[var(--green)]" : t.status === "on_load" ? "bg-[var(--amber-tint)] text-[var(--amber)]" : "bg-[var(--red-tint)] text-[var(--red)]"}`}>{t.status === "on_load" ? "On load" : t.status[0].toUpperCase() + t.status.slice(1)}</span></td>
                            <td className="px-3 py-3.5"><MapPin size={13} className="mr-1 inline text-[var(--faint)]" />{t.location}</td>
                            <td className="px-3 py-3.5">{drv?.name ?? "—"}</td>
                            <td className="px-3 py-3.5 font-bold">{money(rev)}</td>
                            <td className={`px-5 py-3.5 font-bold ${insDays <= 14 ? "text-[var(--red)]" : ""}`}>{fmtDay(t.insuranceExpiry)}{insDays <= 14 ? ` (${insDays}d)` : ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {view === "companies" && (
            <section className="rise mt-6">
              <h2 className="text-[20px] font-bold tracking-tight">Companies</h2>
              <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">Every carrier you dispatch for, on one board. Click a company to filter the whole app.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {state.companies.map((c) => {
                  const cLoads = state.loads.filter((l) => l.companyId === c.id && weekDates.includes(l.pickupDate));
                  const rev = cLoads.filter((l) => l.status !== "pending").reduce((s, l) => s + l.rate, 0);
                  const cDrivers = state.drivers.filter((d) => d.companyId === c.id);
                  return (
                    <article key={c.id} className="card p-5">
                      <div className="flex items-start gap-3">
                        <span className="flex h-12 w-12 items-center justify-center rounded-xl text-[#FFFFFF]" style={{ background: c.color }}><Building2 size={22} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[17px] font-bold">{c.name}</p>
                          <p className="text-[13px] font-semibold text-[var(--muted)]">{c.mc} · {c.dot} · {c.city}</p>
                        </div>
                        <span className="rounded-full bg-[var(--chip)] px-2.5 py-1 text-[12.5px] font-bold text-[var(--accent-text)]">{c.dispatchFeePct}% dispatch fee</span>
                      </div>
                      <div className="mt-4 grid grid-cols-4 divide-x divide-[var(--border-soft)] rounded-xl bg-[var(--inset)] py-3 text-center">
                        <div><p className="text-[17px] font-bold">{money(rev)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Week rev</p></div>
                        <div><p className="text-[17px] font-bold">{cLoads.length}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Loads</p></div>
                        <div><p className="text-[17px] font-bold">{state.trucks.filter((t) => t.companyId === c.id).length}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Trucks</p></div>
                        <div><p className="text-[17px] font-bold">{money(rev * c.dispatchFeePct / 100)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Your fee</p></div>
                      </div>
                      <div className="mt-4 flex items-center gap-3">
                        <span className="flex -space-x-2">
                          {cDrivers.slice(0, 4).map((d) => <span key={d.id} className="rounded-full border-2 border-[var(--card)]"><Avatar initials={d.initials} color={c.color} size={30} /></span>)}
                          {cDrivers.length > 4 && <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 border-[var(--card)] bg-[var(--chip)] text-[12.5px] font-bold text-[var(--accent-text)]">+{cDrivers.length - 4}</span>}
                        </span>
                        <span className="text-[13px] font-semibold text-[var(--muted)]">{cDrivers.length} drivers</span>
                        <button onClick={() => { setCompanyFilter(c.id); setView("whiteboard"); showToast(`Board filtered to ${c.name}`); }}
                          className="ml-auto cursor-pointer rounded-full bg-[#FF4D2E] px-4 py-2 text-[13px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
                          Open board
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {view === "reports" && (() => {
            const byDay = weekDates.map((date) =>
              state.loads.filter((l) => l.pickupDate === date && l.status !== "pending" && (companyFilter === "all" || l.companyId === companyFilter))
                .reduce((s, l) => s + l.rate, 0));
            const max = Math.max(...byDay, 1);
            const lanes = new Map<string, { count: number; rev: number }>();
            state.loads.forEach((l) => {
              const key = `${l.origin.split(",")[0]} → ${l.destination.split(",")[0]}`;
              const cur = lanes.get(key) ?? { count: 0, rev: 0 };
              lanes.set(key, { count: cur.count + 1, rev: cur.rev + l.rate });
            });
            const topLanes = [...lanes.entries()].sort((a, b) => b[1].rev - a[1].rev).slice(0, 5);
            const leaderboard = state.drivers
              .map((d) => ({ d, rev: state.loads.filter((l) => l.driverId === d.id && weekDates.includes(l.pickupDate)).reduce((s, l) => s + l.rate, 0) }))
              .sort((a, b) => b.rev - a.rev).slice(0, 5);
            const truckCounts = {
              onLoad: state.trucks.filter((t) => t.status === "on_load").length,
              available: state.trucks.filter((t) => t.status === "available").length,
              maintenance: state.trucks.filter((t) => t.status === "maintenance").length,
            };
            const utilization = state.trucks.length ? Math.round((truckCounts.onLoad / state.trucks.length) * 100) : 0;
            const peakDay = byDay.indexOf(Math.max(...byDay));
            const feeTotal = state.companies.reduce((s, c) => {
              const rev = state.loads.filter((l) => l.companyId === c.id && weekDates.includes(l.pickupDate) && l.status !== "pending").reduce((x, l) => x + l.rate, 0);
              return s + rev * c.dispatchFeePct / 100;
            }, 0);
            return (
              <section className="rise mt-6">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <h2 className="text-[20px] font-bold tracking-tight">Reports</h2>
                    <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">Week of {fmtDay(weekDates[0])} – {fmtDay(weekDates[6])}</p>
                  </div>
                  <button onClick={exportCsv} className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF4D2E] px-4 py-2.5 text-[13.5px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
                    <Download size={15} /> Export loads CSV
                  </button>
                </div>

                <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                  <div className="card p-5">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[16px] font-bold text-[var(--ink)]">Revenue growth</h3>
                      <p className="text-[13px] font-semibold text-[var(--muted)]">This week · <span className="text-[16px] font-bold text-[var(--ink)]">{money(byDay.reduce((s, n) => s + n, 0))}</span></p>
                    </div>
                    {/* dot-matrix chart, peak day highlighted in accent */}
                    <div className="mt-4 flex gap-3" role="img" aria-label="Daily revenue dot chart">
                      <div className="flex h-[196px] flex-col justify-between py-0.5 text-right text-[12px] font-semibold text-[var(--faint)]">
                        <span>{money(max)}</span><span>{money(max * 0.66)}</span><span>{money(max * 0.33)}</span><span>$0</span>
                      </div>
                      <div className="flex flex-1 items-end gap-2 sm:gap-3">
                        {byDay.map((v, i) => {
                          const rows = 12;
                          const filled = v ? Math.max(1, Math.round((v / max) * rows)) : 0;
                          const isPeak = i === peakDay && v > 0;
                          return (
                            <div key={i} className="relative flex flex-1 flex-col items-center gap-2">
                              {isPeak && (
                                <span className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 rounded-md border border-[var(--border-strong)] bg-[var(--hover)] px-2 py-1 text-[12px] font-bold whitespace-nowrap text-[var(--ink)] shadow-lg shadow-black/50">
                                  {DAYS[i]} · {money(v)}
                                </span>
                              )}
                              <div className="flex h-[196px] flex-col-reverse items-center justify-start gap-[5px] pt-6">
                                {Array.from({ length: rows }).map((_, r) => (
                                  <span key={r} className={`h-[7px] w-[7px] rounded-full sm:h-2 sm:w-2 ${
                                    r < filled ? (isPeak ? "bg-[#FF4D2E]" : weekDates[i] === todayIso ? "bg-[var(--dot-today)]" : "bg-[var(--dot-filled)]") : "bg-[var(--dot-empty)]"
                                  }`} />
                                ))}
                              </div>
                              <span className={`text-[13px] font-bold ${isPeak ? "text-[var(--accent-text)]" : "text-[var(--muted)]"}`}>{DAYS[i]}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-soft)] pt-3 text-[13.5px] font-semibold text-[var(--text-2)]">
                      <span>Your dispatch fees this week: <strong className="text-[var(--green)]">{money(feeTotal)}</strong></span>
                      <span>Avg rate: <strong className="text-[var(--ink)]">{money(revenue / Math.max(weekLoads.filter((l) => l.status !== "pending").length, 1))}</strong> / load</span>
                    </div>
                  </div>

                  {/* fleet utilization gauge */}
                  <div className="card p-5">
                    <h3 className="text-[16px] font-bold text-[var(--ink)]">Fleet utilization</h3>
                    <div className="relative mx-auto mt-2 w-[230px] max-w-full">
                      <svg viewBox="0 0 200 112" className="w-full" role="img" aria-label={`Fleet utilization ${utilization} percent`}>
                        {(() => {
                          const total = Math.max(state.trucks.length, 1);
                          const segs = [
                            { n: truckCounts.available, color: "#3B82F6" },
                            { n: truckCounts.onLoad, color: "#22C55E" },
                            { n: truckCounts.maintenance, color: "#F59E0B" },
                          ];
                          const arc = Math.PI * 82;
                          let offset = 0;
                          return segs.map((seg, i) => {
                            const len = (seg.n / total) * arc;
                            const el = (
                              <circle key={i} cx="100" cy="102" r="82" fill="none" stroke={seg.color} strokeWidth="9"
                                strokeDasharray={`${Math.max(len - 3, 0)} ${arc * 2}`}
                                strokeDashoffset={-offset}
                                transform="rotate(180 100 102)" strokeLinecap="round" />
                            );
                            offset += len;
                            return el;
                          });
                        })()}
                      </svg>
                      <div className="absolute inset-x-0 bottom-0 text-center">
                        <p className="text-[30px] leading-none font-semibold tracking-tight text-[var(--ink)]">{utilization}%</p>
                        <p className="mt-1 text-[13px] font-semibold text-[var(--muted)]">{truckCounts.onLoad} of {state.trucks.length} trucks on load</p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-soft)] pt-3 text-center">
                      {[
                        { label: "On load", n: truckCounts.onLoad, color: "bg-green-500" },
                        { label: "Available", n: truckCounts.available, color: "bg-blue-500" },
                        { label: "Maintenance", n: truckCounts.maintenance, color: "bg-amber-500" },
                      ].map((g) => (
                        <div key={g.label}>
                          <p className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[var(--muted)]"><span className={`h-2 w-2 rounded-full ${g.color}`} />{g.label}</p>
                          <p className="mt-0.5 text-[15px] font-bold text-[var(--ink)]">{state.trucks.length ? Math.round((g.n / state.trucks.length) * 100) : 0}%</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 xl:grid-cols-3">
                  <div className="card p-5">
                    <h3 className="text-[16px] font-bold">Driver leaderboard</h3>
                    <ul className="mt-3 space-y-2.5">
                      {leaderboard.map(({ d, rev }, i) => (
                        <li key={d.id} className="flex items-center gap-3">
                          <span className="w-4 text-center text-[14px] font-bold text-[var(--faint)]">{i + 1}</span>
                          <Avatar initials={d.initials} color={company(d.companyId)?.color ?? "#E64A2E"} size={34} />
                          <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-bold">{d.name}</span>
                          <span className="block text-[13px] font-semibold text-[var(--muted)]">{company(d.companyId)?.name}</span></span>
                          <span className="hidden h-2 w-14 shrink-0 overflow-hidden rounded-full bg-[var(--chip)] sm:block">
                            <span className="block h-full rounded-full bg-[#FF4D2E]" style={{ width: `${leaderboard[0]?.rev ? (rev / leaderboard[0].rev) * 100 : 0}%` }} />
                          </span>
                          <span className="w-16 text-right text-[14.5px] font-bold">{money(rev)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="card p-5">
                    <h3 className="text-[16px] font-bold">Top lanes</h3>
                    <ul className="mt-3 space-y-2.5">
                      {topLanes.map(([lane, v], i) => (
                        <li key={lane} className="flex items-center gap-3 rounded-xl bg-[var(--inset)] px-3.5 py-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--chip)] text-[13px] font-bold text-[var(--accent-text)]">{i + 1}</span>
                          <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold">{lane}</span>
                          <span className="block text-[13px] font-semibold text-[var(--muted)]">{v.count} load{v.count > 1 ? "s" : ""}</span></span>
                          <span className="text-[14px] font-bold">{money(v.rev)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="card p-5">
                    <h3 className="text-[16px] font-bold">Company breakdown</h3>
                    <ul className="mt-3 space-y-3">
                      {state.companies.map((c) => {
                        const rev = state.loads.filter((l) => l.companyId === c.id && weekDates.includes(l.pickupDate) && l.status !== "pending").reduce((s, l) => s + l.rate, 0);
                        return (
                          <li key={c.id}>
                            <div className="flex items-center gap-2 text-[14px] font-bold">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                              <span className="min-w-0 flex-1 truncate">{c.name}</span>
                              <span className="text-[13px] font-semibold text-[var(--muted)]">fee {money(rev * c.dispatchFeePct / 100)}</span>
                              <span>{money(rev)}</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--chip)]">
                              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${revenue ? (rev / revenue) * 100 : 0}%`, background: c.color }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </section>
            );
          })()}

          {view === "documents" && (
            <DocumentsView
              documents={state.documents}
              onUpload={(name) => {
                const doc = { id: crypto.randomUUID(), name, kind: "BOL" as const, owner: displayName, status: "pending" as const, expires: iso(addDays(new Date(), 365)), size: "—" };
                setState((s) => ({ ...s, documents: [doc, ...s.documents] }));
                if (workspace) {
                  addDocumentRow(workspace.id, doc).catch((e) =>
                    showToast(e instanceof Error ? `Save failed: ${e.message}` : "Save failed"));
                }
                showToast(`"${name}" added — pending verification`);
              }}
            />
          )}

          {view === "settings" && (
            <SettingsView
              theme={theme}
              onToggleTheme={toggleTheme}
              companies={state.companies}
              onFeeChange={(id, pct) => {
                setState((s) => ({ ...s, companies: s.companies.map((c) => c.id === id ? { ...c, dispatchFeePct: pct } : c) }));
                updateCompanyFee(id, pct).catch(() => showToast("Fee could not be saved"));
              }}
              onReset={() => {
                if (state.companies.length > 0) { showToast("Board already has data — sample data only fills an empty board"); return; }
                void seedSample();
              }}
              showToast={showToast}
            />
          )}

          <footer className="mt-10 pb-4 text-center text-[13px] font-semibold text-[var(--faint)]">
            DispatchBoard · Live board — changes save to Supabase and sync to your team in real time.
          </footer>
        </main>
      </div>

      {/* ---------- floating load detail ---------- */}
      {selected && (
        <LoadDetail
          load={selected}
          company={company(selected.companyId)}
          driverName={driver(selected.driverId)?.name}
          truckUnit={truck(selected.truckId)?.unit}
          onClose={() => setSelectedId(null)}
          onStatus={(status) => { updateLoad(selected.id, { status }, `Status changed to ${STATUS_META[status].label}`); showToast(`${selected.ref} marked ${STATUS_META[status].label}`); }}
          onToggleDoc={(kind) => updateLoad(selected.id, { docs: selected.docs.map((d) => d.kind === kind ? { ...d, done: !d.done } : d) })}
          onEdit={() => setModal({ mode: "edit", load: selected })}
          onAssign={() => setModal({ mode: "assign", load: selected })}
        />
      )}

      {/* ---------- add / edit / assign modal ---------- */}
      {modal && (
        <LoadModal
          key={modal.mode + (modal.load?.id ?? modal.driverId ?? "new")}
          state={state}
          modal={modal}
          onClose={() => setModal(null)}
          onSave={saveLoad}
        />
      )}

      {toast && (
        <div className="pop fixed bottom-5 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--hover)] px-4.5 py-3 text-[14px] font-bold text-[var(--ink)] shadow-2xl shadow-black/60" role="status">
          <Check size={15} className="text-[var(--green)]" />{toast}
        </div>
      )}
    </div>
  );
}

/* ================= Loads table ================= */
function LoadsView({ loads, company, driverName, truckUnit, onOpen, onAdd, onExport }: {
  loads: Load[];
  company: (id: string) => Company | undefined;
  driverName: (id: string | null) => string;
  truckUnit: (id: string | null) => string;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onExport: () => void;
}) {
  const [sort, setSort] = useState<"date" | "rate" | "rpm">("date");
  const [filter, setFilter] = useState<string>("all");
  const rows = loads
    .filter((l) => filter === "all" || l.status === filter)
    .sort((a, b) => sort === "rate" ? b.rate - a.rate : sort === "rpm" ? b.rate / b.miles - a.rate / a.miles : a.pickupDate.localeCompare(b.pickupDate));
  return (
    <section className="rise mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <div>
          <h2 className="text-[20px] font-bold tracking-tight">Loads</h2>
          <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">{rows.length} loads · {money(rows.reduce((s, l) => s + l.rate, 0))} total value</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}
            className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2 text-[13.5px] font-bold shadow-sm">
            <option value="all">All statuses</option>
            {(Object.keys(STATUS_META) as LoadStatus[]).map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
          </select>
          <select aria-label="Sort loads" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}
            className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2 text-[13.5px] font-bold shadow-sm">
            <option value="date">Sort: Pickup date</option>
            <option value="rate">Sort: Highest rate</option>
            <option value="rpm">Sort: Best $/mile</option>
          </select>
          <button onClick={onExport} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--raised)] px-4 py-2 text-[13.5px] font-bold shadow-sm transition hover:border-[var(--border-strong)]">
            <Download size={14} /> CSV
          </button>
          <button onClick={onAdd} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF4D2E] px-4 py-2 text-[13.5px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
            <Plus size={14} /> Add Load
          </button>
        </div>
      </div>
      <div className="card mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead><tr className="border-b border-[var(--border-soft)] bg-[var(--inset)] text-[12.5px] font-bold tracking-wide text-[var(--muted)] uppercase">
              <th className="px-5 py-3.5">Load</th><th className="px-3 py-3.5">Lane</th><th className="px-3 py-3.5">Driver / Truck</th>
              <th className="px-3 py-3.5">Pickup</th><th className="px-3 py-3.5">Rate</th><th className="px-3 py-3.5">$/Mile</th>
              <th className="px-3 py-3.5">Broker</th><th className="px-5 py-3.5">Status</th>
            </tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} onClick={() => onOpen(l.id)} tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && onOpen(l.id)}
                  className="cursor-pointer border-b border-[var(--border-faint)] text-[14px] font-semibold transition last:border-0 hover:bg-[var(--card)]">
                  <td className="px-5 py-3.5">
                    <span className="block font-bold">{l.ref}</span>
                    <span className="flex items-center gap-1 text-[12.5px] text-[var(--faint)]"><span className="h-2 w-2 rounded-full" style={{ background: company(l.companyId)?.color }} />{company(l.companyId)?.name}</span>
                  </td>
                  <td className="px-3 py-3.5"><span className="font-bold">{l.origin} → {l.destination}</span><span className="block text-[12.5px] text-[var(--faint)]">{l.equipment} · {l.miles} mi · {l.weight}</span></td>
                  <td className="px-3 py-3.5">{driverName(l.driverId)}<span className="block text-[12.5px] text-[var(--faint)]">{truckUnit(l.truckId)}</span></td>
                  <td className="px-3 py-3.5">{fmtDay(l.pickupDate)}<span className="block text-[12.5px] text-[var(--faint)]">{l.pickupTime}</span></td>
                  <td className="px-3 py-3.5 font-bold">{money(l.rate)}</td>
                  <td className="px-3 py-3.5 font-bold text-[var(--accent-text)]">${(l.rate / Math.max(l.miles, 1)).toFixed(2)}</td>
                  <td className="px-3 py-3.5">{l.broker}</td>
                  <td className="px-5 py-3.5"><Pill status={l.status} /></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={8} className="px-5 py-10 text-center text-[14px] font-semibold text-[var(--muted)]">No loads match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* ================= Documents ================= */
function DocumentsView({ documents, onUpload }: {
  documents: AppState["documents"];
  onUpload: (name: string) => void;
}) {
  const [filter, setFilter] = useState("all");
  const rows = documents.filter((d) => filter === "all" || d.status === filter);
  const badge = (s: string) =>
    s === "verified" ? "bg-[var(--green-tint)] text-[var(--green)]" : s === "pending" ? "bg-[var(--blue-tint)] text-[var(--blue)]"
    : s === "expiring" ? "bg-[var(--amber-tint)] text-[var(--amber)]" : "bg-[var(--red-tint)] text-[var(--red)]";
  return (
    <section className="rise mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <div>
          <h2 className="text-[20px] font-bold tracking-tight">Documents</h2>
          <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">Rate cons, BOLs, PODs, insurance, W9s — expiry tracked automatically</p>
        </div>
        <div className="ml-auto flex gap-2">
          <select aria-label="Filter documents" value={filter} onChange={(e) => setFilter(e.target.value)}
            className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2 text-[13.5px] font-bold shadow-sm">
            <option value="all">All documents</option><option value="verified">Verified</option>
            <option value="pending">Pending</option><option value="expiring">Expiring</option><option value="missing">Missing</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF4D2E] px-4 py-2 text-[13.5px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">
            <Upload size={14} /> Upload
            <input type="file" className="sr-only" aria-label="Upload document"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f.name); e.target.value = ""; }} />
          </label>
        </div>
      </div>
      <div className="card mt-4 overflow-hidden">
        <ul className="divide-y divide-[var(--border-faint)]">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center gap-3.5 px-5 py-3.5 transition hover:bg-[var(--hover-soft)]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--chip)] text-[var(--accent-text)]"><FileText size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-bold">{d.name}</p>
                <p className="text-[13px] font-semibold text-[var(--muted)]">{d.kind} · {d.owner} · {d.size}</p>
              </div>
              <span className="hidden text-[13px] font-semibold text-[var(--muted)] sm:block">
                {d.status === "missing" ? "Not uploaded" : `Expires ${fmtDay(d.expires)}`}
              </span>
              <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold capitalize ${badge(d.status)}`}>{d.status}</span>
            </li>
          ))}
          {rows.length === 0 && <li className="px-5 py-10 text-center text-[14px] font-semibold text-[var(--muted)]">No documents in this state.</li>}
        </ul>
      </div>
    </section>
  );
}

/* ================= Settings ================= */
function SettingsView({ theme, onToggleTheme, companies, onFeeChange, onReset, showToast }: {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  companies: Company[];
  onFeeChange: (id: string, pct: number) => void;
  onReset: () => void;
  showToast: (m: string) => void;
}) {
  const [toggles, setToggles] = useState({ alerts: true, digest: true, ai: false, sms: false });
  const [workspace, setWorkspace] = useState("Ali Dispatch Desk");
  const team = [
    { name: "Ali Rizwan", role: "Owner / Dispatch Manager", initials: "AR", color: "#E64A2E" },
    { name: "Haseeb Bhatti", role: "Dispatcher", initials: "HB", color: "#0ea5e9" },
    { name: "Sara Khan", role: "Accounting (view only)", initials: "SK", color: "#0F766E" },
  ];
  const Toggle = ({ k, label, sub }: { k: keyof typeof toggles; label: string; sub: string }) => (
    <div className="flex items-center gap-3 py-3">
      <div className="flex-1"><p className="text-[14.5px] font-bold">{label}</p><p className="text-[13px] font-semibold text-[var(--muted)]">{sub}</p></div>
      <button role="switch" aria-checked={toggles[k]} aria-label={label}
        onClick={() => { setToggles((t) => ({ ...t, [k]: !t[k] })); showToast(`${label} ${toggles[k] ? "off" : "on"}`); }}
        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition ${toggles[k] ? "bg-[#FF4D2E]" : "bg-[var(--border-strong)]"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${toggles[k] ? "left-6" : "left-1"}`} />
      </button>
    </div>
  );
  return (
    <section className="rise mt-6">
      <h2 className="text-[20px] font-bold tracking-tight">Settings</h2>
      <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--muted)]">Workspace, team, dispatch fees and notifications</p>
      <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="card p-5">
            <h3 className="text-[16px] font-bold">Workspace</h3>
            <label className="mt-3 block text-[13px] font-bold tracking-wide text-[var(--muted)] uppercase">Dispatch desk name</label>
            <div className="mt-1.5 flex gap-2">
              <input value={workspace} onChange={(e) => setWorkspace(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-[14.5px] font-semibold focus:border-[var(--border-strong)]" />
              <button onClick={() => showToast("Workspace name saved")} className="cursor-pointer rounded-full bg-[#FF4D2E] px-4 py-2.5 text-[13.5px] font-bold text-[#1C0A05]">Save</button>
            </div>
            <h3 className="mt-6 text-[16px] font-bold">Team &amp; roles</h3>
            <ul className="mt-2 divide-y divide-[var(--border-faint)]">
              {team.map((m) => (
                <li key={m.name} className="flex items-center gap-3 py-3">
                  <Avatar initials={m.initials} color={m.color} size={36} />
                  <div className="flex-1"><p className="text-[14.5px] font-bold">{m.name}</p><p className="text-[13px] font-semibold text-[var(--muted)]">{m.role}</p></div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[12.5px] font-bold text-emerald-700">Active</span>
                </li>
              ))}
            </ul>
            <button onClick={() => showToast("Invite link copied — share it with your team")}
              className="mt-2 w-full cursor-pointer rounded-full border border-dashed border-[var(--border-strong)] py-2.5 text-[13.5px] font-bold text-[var(--accent-text)] transition hover:bg-[var(--hover)]">
              + Invite dispatcher
            </button>
          </div>
          <div className="card p-5">
            <h3 className="text-[16px] font-bold">Sample data</h3>
            <p className="mt-1 text-[13.5px] font-semibold text-[var(--muted)]">Your board data is saved in Supabase and syncs live to your team. Sample data only fills an empty board.</p>
            <button onClick={onReset} className="mt-3 cursor-pointer rounded-full border border-[var(--border)] px-4 py-2.5 text-[13.5px] font-bold transition hover:border-[var(--border-strong)] hover:bg-[var(--hover)]">
              Add sample data
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="card p-5">
            <h3 className="text-[16px] font-bold">Appearance</h3>
            <p className="mt-1 text-[13.5px] font-semibold text-[var(--muted)]">Dark is the default. Your choice is saved in this browser.</p>
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-full border border-[var(--border)] bg-[var(--inset)] p-1" role="group" aria-label="Theme">
              {(["dark", "light"] as const).map((t) => (
                <button key={t} onClick={() => { if (theme !== t) onToggleTheme(); }} aria-pressed={theme === t}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-[13.5px] font-bold capitalize transition ${theme === t ? "bg-[#FF4D2E] text-[#1C0A05]" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}>
                  {t === "dark" ? <Moon size={14} /> : <Sun size={14} />}{t}
                </button>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <h3 className="text-[16px] font-bold">Dispatch fee defaults</h3>
            <p className="mt-1 text-[13.5px] font-semibold text-[var(--muted)]">Your cut per company, applied to every load automatically.</p>
            <ul className="mt-3 space-y-3">
              {companies.map((c) => (
                <li key={c.id} className="flex items-center gap-3">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                  <span className="min-w-0 flex-1 truncate text-[14.5px] font-bold">{c.name}</span>
                  <span className="flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5">
                    <input type="number" min={0} max={30} value={c.dispatchFeePct} aria-label={`Dispatch fee for ${c.name}`}
                      onChange={(e) => onFeeChange(c.id, Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
                      className="w-10 text-center text-[14px] font-bold" />
                    <span className="text-[13px] font-bold text-[var(--muted)]">%</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <h3 className="text-[16px] font-bold">Notifications</h3>
            <div className="divide-y divide-[var(--border-faint)]">
              <Toggle k="alerts" label="Expiry & issue alerts" sub="Insurance, medical cards, load issues" />
              <Toggle k="digest" label="Daily board digest" sub="Morning summary email at 7:00 AM" />
              <Toggle k="ai" label="AI load matching" sub="Suggest drivers for pending loads" />
              <Toggle k="sms" label="Driver SMS updates" sub="Text drivers on assignment & changes" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ================= Floating load detail ================= */
function LoadDetail({ load, company, driverName, truckUnit, onClose, onStatus, onToggleDoc, onEdit, onAssign }: {
  load: Load;
  company?: Company;
  driverName?: string;
  truckUnit?: string;
  onClose: () => void;
  onStatus: (s: LoadStatus) => void;
  onToggleDoc: (kind: string) => void;
  onEdit: () => void;
  onAssign: () => void;
}) {
  const fee = company ? (load.rate * company.dispatchFeePct) / 100 : 0;
  return (
    <>
      <button aria-label="Close load details" onClick={onClose} className="fixed inset-0 z-40 cursor-pointer bg-black/60 backdrop-blur-[2px]" />
      <aside className="slidein fixed top-3 right-3 bottom-3 z-50 flex w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--raised)] shadow-2xl shadow-black/60" aria-label={`Load ${load.ref} details`}>
        <div className="bg-[var(--inset)] border-b border-[var(--border-soft)] px-5 py-4">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[12.5px] font-bold tracking-wide text-[var(--muted)] uppercase">
                {load.ref} · {company?.name}
              </p>
              <h3 className="mt-1 text-[20px] leading-tight font-bold tracking-tight">{load.origin} → {load.destination}</h3>
            </div>
            <Pill status={load.status} />
            <button aria-label="Close" onClick={onClose} className="cursor-pointer rounded-full bg-[var(--raised)] p-1.5 shadow-sm transition hover:bg-[var(--hover)]"><X size={16} /></button>
          </div>
          {/* route timeline */}
          <div className="mt-4 flex items-center gap-2 text-[13px] font-bold">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-500 ring-4 ring-blue-500/20" />{load.origin}</span>
            <span className="relative h-0.5 flex-1 rounded bg-[var(--border-strong)]" />
            <span className="rounded-full bg-[var(--raised)] px-2 py-0.5 text-[12.5px] font-bold shadow-sm">{load.miles} mi</span>
            <span className="relative h-0.5 flex-1 rounded bg-[var(--border-strong)]" />
            <span className="flex items-center gap-1.5">{load.destination}<span className="h-2.5 w-2.5 rounded-full bg-red-500 ring-4 ring-red-500/20" /></span>
          </div>
          <p className="mt-2 flex justify-between text-[13px] font-semibold text-[var(--muted)]">
            <span>Pickup {fmtDay(load.pickupDate)} · {load.pickupTime}</span>
            <span>Deliver {fmtDay(load.deliveryDate)}</span>
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 divide-x divide-[var(--border-soft)] rounded-xl bg-[var(--inset)] py-3 text-center">
            <div><p className="text-[18px] font-bold">{money(load.rate)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Rate</p></div>
            <div><p className="text-[18px] font-bold">${(load.rate / Math.max(load.miles, 1)).toFixed(2)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Per mile</p></div>
            <div><p className="text-[18px] font-bold text-[var(--green)]">{money(fee)}</p><p className="text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase">Your {company?.dispatchFeePct}% fee</p></div>
          </div>

          <dl className="mt-4 space-y-2 text-[14px] font-semibold">
            {[
              ["Driver", driverName ?? "Unassigned"],
              ["Truck", truckUnit ?? "—"],
              ["Equipment", load.equipment],
              ["Commodity", load.commodity || "—"],
              ["Weight", load.weight || "—"],
              ["Broker", load.broker],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-[var(--faint)]">{k}</dt><dd className="text-right font-bold">{v}</dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[var(--faint)]">Broker contact</dt>
              <dd className="flex items-center gap-1.5 text-right font-bold"><Phone size={13} className="text-[var(--accent-text)]" />{load.brokerContact}</dd>
            </div>
          </dl>

          {load.notes && (
            <p className="mt-4 rounded-xl border border-amber-500/30 bg-[var(--amber-tint)] px-3.5 py-2.5 text-[13.5px] leading-relaxed font-semibold text-[var(--amber-strong)]">{load.notes}</p>
          )}

          <h4 className="mt-5 text-[14px] font-bold tracking-wide uppercase">Documents</h4>
          <ul className="mt-2 space-y-1.5">
            {load.docs.map((d) => (
              <li key={d.kind}>
                <button onClick={() => onToggleDoc(d.kind)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-soft)] px-3 py-2.5 text-left text-[14px] font-bold transition hover:border-[var(--border-strong)]">
                  <span className={`flex h-5 w-5 items-center justify-center rounded-md ${d.done ? "bg-emerald-500 text-[#FFFFFF]" : "border-2 border-[var(--border-strong)] text-transparent"}`}><Check size={13} strokeWidth={3.5} /></span>
                  {d.kind}
                  <span className={`ml-auto text-[12.5px] font-bold ${d.done ? "text-[var(--green)]" : "text-[var(--faint)]"}`}>{d.done ? "On file" : "Missing"}</span>
                </button>
              </li>
            ))}
          </ul>

          <h4 className="mt-5 text-[14px] font-bold tracking-wide uppercase">Change status</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(Object.keys(STATUS_META) as LoadStatus[]).map((s) => (
              <button key={s} onClick={() => onStatus(s)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-bold transition ${load.status === s ? "bg-[#FF4D2E] text-[#1C0A05]" : `${STATUS_META[s].pill} hover:opacity-80`}`}>
                {STATUS_META[s].label}
              </button>
            ))}
          </div>

          <h4 className="mt-5 text-[14px] font-bold tracking-wide uppercase">Activity</h4>
          <ul className="mt-2 space-y-2.5">
            {[...load.activity].reverse().map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[13.5px] font-semibold">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#FF4D2E]" />
                <span className="flex-1">{a.text}</span>
                <span className="shrink-0 text-[12.5px] text-[var(--faint)]">{a.at}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex gap-2 border-t border-[var(--border-soft)] px-5 py-4">
          {load.driverId === null && (
            <button onClick={onAssign} className="flex-1 cursor-pointer rounded-full bg-[#FF4D2E] py-3 text-[14px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42]">Assign driver</button>
          )}
          <button onClick={onEdit} className="flex-1 cursor-pointer rounded-full border border-[var(--border)] py-3 text-[14px] font-bold transition hover:border-[var(--border-strong)] hover:bg-[var(--hover)]">Edit load</button>
        </div>
      </aside>
    </>
  );
}

/* ================= Add / Edit / Assign modal ================= */
function LoadModal({ state, modal, onClose, onSave }: {
  state: AppState;
  modal: { mode: "add" | "edit" | "assign"; load?: Load; driverId?: string; date?: string };
  onClose: () => void;
  onSave: (load: Load, isNew: boolean) => void;
}) {
  const base = modal.load;
  const presetDriver = modal.driverId ? state.drivers.find((d) => d.id === modal.driverId) : undefined;
  const [form, setForm] = useState({
    companyId: base?.companyId ?? presetDriver?.companyId ?? state.companies[0].id,
    driverId: base?.driverId ?? modal.driverId ?? "",
    origin: base?.origin ?? "",
    destination: base?.destination ?? "",
    pickupDate: base?.pickupDate ?? modal.date ?? iso(new Date()),
    pickupTime: base?.pickupTime ?? "08:00",
    deliveryDate: base?.deliveryDate ?? modal.date ?? iso(new Date()),
    rate: base ? String(base.rate) : "",
    miles: base ? String(base.miles) : "",
    broker: base?.broker ?? "TQL",
    equipment: base?.equipment ?? "Dry Van",
    status: (base?.status ?? (modal.driverId ? "booked" : "pending")) as LoadStatus,
    commodity: base?.commodity ?? "",
    weight: base?.weight ?? "",
  });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const rate = Number(form.rate) || 0;
  const miles = Number(form.miles) || 0;
  const valid = form.origin.trim() && form.destination.trim() && rate > 0 && miles > 0;
  const companyDrivers = state.drivers.filter((d) => d.companyId === form.companyId);

  const submit = () => {
    if (!valid) return;
    const drv = state.drivers.find((d) => d.id === form.driverId);
    const load: Load = {
      id: base?.id ?? crypto.randomUUID(),
      ref: base?.ref ?? `L-${1000 + Math.floor(Math.random() * 9000)}`,
      companyId: form.companyId,
      driverId: form.driverId || null,
      truckId: drv?.truckId ?? base?.truckId ?? null,
      origin: form.origin.trim(),
      destination: form.destination.trim(),
      pickupDate: form.pickupDate,
      pickupTime: form.pickupTime,
      deliveryDate: form.deliveryDate,
      rate, miles,
      broker: form.broker,
      brokerContact: base?.brokerContact ?? "—",
      equipment: form.equipment,
      status: form.driverId ? (form.status === "pending" ? "booked" : form.status) : "pending",
      weight: form.weight,
      commodity: form.commodity,
      notes: base?.notes ?? "",
      docs: base?.docs ?? [
        { kind: "Rate Confirmation", done: false },
        { kind: "BOL", done: false },
        { kind: "POD", done: false },
      ],
      activity: [...(base?.activity ?? []), { at: "Now", text: base ? (modal.mode === "assign" ? `Assigned to ${drv?.name ?? "driver"}` : "Load updated") : "Load created" }],
    };
    onSave(load, !base);
  };

  const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2.5 text-[14.5px] font-semibold focus:border-[var(--border-strong)]";
  const labelCls = "mb-1.5 block text-[13px] font-bold tracking-wide text-[var(--muted)] uppercase";
  const title = modal.mode === "assign" ? `Assign ${base?.ref} to a driver` : modal.mode === "edit" ? `Edit ${base?.ref}` : "Add a new load";

  return (
    <>
      <button aria-label="Close dialog" onClick={onClose} className="fixed inset-0 z-50 cursor-pointer bg-black/65 backdrop-blur-[2px]" />
      <div className="pop fixed inset-x-3 top-[4vh] z-[60] mx-auto max-h-[92vh] w-auto max-w-[640px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--raised)] shadow-2xl shadow-black/60" role="dialog" aria-modal="true" aria-label={title}>
        <div className="bg-[var(--inset)] flex items-center gap-2 border-b border-[var(--border-soft)] px-6 py-4">
          <Sparkles size={18} className="text-[var(--accent-text)]" />
          <h3 className="flex-1 text-[18px] font-bold tracking-tight">{title}</h3>
          <button aria-label="Close" onClick={onClose} className="cursor-pointer rounded-full bg-[var(--raised)] p-1.5 shadow-sm transition hover:bg-[var(--hover)]"><X size={16} /></button>
        </div>
        <form className="grid grid-cols-2 gap-4 px-6 py-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div>
            <label className={labelCls} htmlFor="f-company">Company</label>
            <select id="f-company" className={inputCls} value={form.companyId}
              onChange={(e) => { set("companyId", e.target.value); set("driverId", ""); }}>
              {state.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-driver">Driver</label>
            <select id="f-driver" className={inputCls} value={form.driverId} onChange={(e) => set("driverId", e.target.value)}>
              <option value="">Unassigned (pending)</option>
              {companyDrivers.map((d) => (
                <option key={d.id} value={d.id}>{d.name} · {state.trucks.find((t) => t.id === d.truckId)?.unit} ({d.status.replace("_", " ")})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-origin">Origin</label>
            <input id="f-origin" className={inputCls} placeholder="Dallas, TX" value={form.origin} onChange={(e) => set("origin", e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-dest">Destination</label>
            <input id="f-dest" className={inputCls} placeholder="Atlanta, GA" value={form.destination} onChange={(e) => set("destination", e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-pickup">Pickup date</label>
            <input id="f-pickup" type="date" className={inputCls} value={form.pickupDate} onChange={(e) => set("pickupDate", e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="f-time">Time</label>
              <input id="f-time" type="time" className={inputCls} value={form.pickupTime} onChange={(e) => set("pickupTime", e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="f-delivery">Delivery</label>
              <input id="f-delivery" type="date" className={inputCls} value={form.deliveryDate} onChange={(e) => set("deliveryDate", e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-rate">Rate ($)</label>
            <input id="f-rate" type="number" min={1} className={inputCls} placeholder="2850" value={form.rate} onChange={(e) => set("rate", e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-miles">Miles</label>
            <input id="f-miles" type="number" min={1} className={inputCls} placeholder="781" value={form.miles} onChange={(e) => set("miles", e.target.value)} required />
          </div>
          <div className="col-span-2 -my-1 flex items-center gap-2 rounded-xl bg-[var(--inset)] px-4 py-2.5 text-[13.5px] font-bold text-[var(--text-2)]">
            <CircleDollarSign size={15} className="text-[var(--accent-text)]" />
            {rate > 0 && miles > 0
              ? <>That is <strong className="text-[var(--accent-text)]">${(rate / miles).toFixed(2)}/mile</strong> · your dispatch fee <strong className="text-[var(--green)]">{money(rate * (state.companies.find((c) => c.id === form.companyId)?.dispatchFeePct ?? 0) / 100)}</strong></>
              : "Enter rate and miles to see $/mile and your dispatch fee"}
          </div>
          <div>
            <label className={labelCls} htmlFor="f-broker">Broker</label>
            <select id="f-broker" className={inputCls} value={form.broker} onChange={(e) => set("broker", e.target.value)}>
              {["TQL", "CH Robinson", "Coyote Logistics", "Echo Global", "XPO Logistics", "Landstar", "ArcBest", "Direct shipper"].map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-equip">Equipment</label>
            <select id="f-equip" className={inputCls} value={form.equipment} onChange={(e) => set("equipment", e.target.value)}>
              {["Dry Van", "Reefer", "Flatbed", "Box Truck", "Power Only", "Step Deck"].map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-commodity">Commodity</label>
            <input id="f-commodity" className={inputCls} placeholder="Packaged beverages" value={form.commodity} onChange={(e) => set("commodity", e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-weight">Weight</label>
            <input id="f-weight" className={inputCls} placeholder="38,400 lb" value={form.weight} onChange={(e) => set("weight", e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className={labelCls} htmlFor="f-status">Status</label>
            <div className="flex flex-wrap gap-1.5" id="f-status">
              {(Object.keys(STATUS_META) as LoadStatus[]).map((s) => (
                <button type="button" key={s} onClick={() => set("status", s)}
                  className={`cursor-pointer rounded-full px-3.5 py-2 text-[13.5px] font-bold transition ${form.status === s ? "bg-[#FF4D2E] text-[#1C0A05]" : `${STATUS_META[s].pill} hover:opacity-80`}`}>
                  {STATUS_META[s].label}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-2 mt-1 flex gap-2">
            <button type="button" onClick={onClose} className="cursor-pointer rounded-full border border-[var(--border)] px-5 py-3 text-[14px] font-bold transition hover:bg-[var(--hover)]">Cancel</button>
            <button type="submit" disabled={!valid}
              className="flex-1 cursor-pointer rounded-full bg-[#FF4D2E] py-3 text-[14px] font-bold text-[#1C0A05] shadow-lg shadow-black/40 transition enabled:hover:bg-[#FF5F42] disabled:cursor-not-allowed disabled:opacity-40">
              {modal.mode === "assign" ? "Assign driver" : modal.mode === "edit" ? "Save changes" : "Add load to board"}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

/* ================= Auth / workspace setup ================= */
function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-4 py-10 text-[var(--ink)]">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-[9px] bg-[#FF4D2E] text-[#FFFFFF]">
            <Route size={22} />
          </span>
          <div>
            <p className="text-[20px] leading-tight font-bold tracking-tight">DispatchBoard</p>
            <p className="text-[12.5px] font-semibold whitespace-nowrap text-[var(--muted)]">One whiteboard. Every load.</p>
          </div>
        </div>
        <div className="card p-6">
          <h1 className="text-[20px] font-bold tracking-tight">{title}</h1>
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </div>
  );
}

const authInputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--raised)] px-3.5 py-2.5 text-[14.5px] font-semibold focus:border-[var(--border-strong)]";
const authLabelCls = "mb-1.5 block text-[13px] font-bold tracking-wide text-[var(--muted)] uppercase";

function AuthScreen() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null); setNotice(null);
    try {
      const db = supabase();
      if (mode === "signup") {
        const { data, error: err } = await db.auth.signUp({
          email: email.trim(), password,
          options: { data: { full_name: name.trim() } },
        });
        if (err) throw err;
        if (!data.session) {
          setNotice("Account created. Check your email and click the confirmation link, then log in.");
          setMode("login");
        }
      } else {
        const { error: err } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={mode === "login" ? "Welcome back" : "Create your account"}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {mode === "signup" && (
          <div>
            <label className={authLabelCls} htmlFor="auth-name">Your name</label>
            <input id="auth-name" className={authInputCls} value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ali Rizwan" autoComplete="name" required />
          </div>
        )}
        <div>
          <label className={authLabelCls} htmlFor="auth-email">Email</label>
          <input id="auth-email" type="email" className={authInputCls} value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com"
            autoComplete="email" required />
        </div>
        <div>
          <label className={authLabelCls} htmlFor="auth-password">Password</label>
          <input id="auth-password" type="password" className={authInputCls} value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
            autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required />
        </div>
        {error && <p className="rounded-xl border border-red-500/30 bg-[var(--red-tint)] px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--red)]">{error}</p>}
        {notice && <p className="rounded-xl border border-emerald-500/30 bg-[var(--green-tint)] px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--green)]">{notice}</p>}
        <button type="submit" disabled={busy}
          className="cursor-pointer rounded-full bg-[#FF4D2E] py-3 text-[14.5px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42] disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "Please wait…" : mode === "login" ? "Log in to your board" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-center text-[13.5px] font-semibold text-[var(--muted)]">
        {mode === "login" ? "New to DispatchBoard? " : "Already have an account? "}
        <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(null); setNotice(null); }}
          className="cursor-pointer font-bold text-[var(--accent-text)] hover:underline">
          {mode === "login" ? "Create an account" : "Log in"}
        </button>
      </p>
    </AuthShell>
  );
}

function WorkspaceSetup({ onCreated }: { onCreated: (wsId: string, name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const wsId = await createWorkspace(name.trim());
      await onCreated(wsId, name.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your dispatch desk.");
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Set up your dispatch desk">
      <p className="text-[14px] leading-relaxed font-semibold text-[var(--muted)]">
        This is your workspace — every carrier company, truck and load you dispatch will live here,
        visible only to your team.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <div>
          <label className={authLabelCls} htmlFor="ws-name">Dispatch desk name</label>
          <input id="ws-name" className={authInputCls} value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Ali Dispatch Desk" required />
        </div>
        {error && <p className="rounded-xl border border-red-500/30 bg-[var(--red-tint)] px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--red)]">{error}</p>}
        <button type="submit" disabled={busy || !name.trim()}
          className="cursor-pointer rounded-full bg-[#FF4D2E] py-3 text-[14.5px] font-bold text-[#1C0A05] transition hover:bg-[#FF5F42] disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "Creating…" : "Create my board"}
        </button>
        <button type="button" onClick={() => void supabase().auth.signOut()}
          className="cursor-pointer text-[13.5px] font-bold text-[var(--muted)] hover:text-[var(--ink)]">
          Log out
        </button>
      </form>
    </AuthShell>
  );
}
