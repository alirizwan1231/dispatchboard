// DispatchBoard data access — Supabase (Postgres + Auth + Realtime).
// Maps database rows (snake_case) to the AppState shapes the UI already uses.

import { supabase } from "./supabase";
import {
  AppState, Company, DocRecord, Driver, Load, Truck, seedState,
} from "./data";

export interface WorkspaceInfo {
  id: string;
  name: string;
  role: "admin" | "dispatcher";
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const dateOr = (v: unknown, fallback: string) => (typeof v === "string" && v ? v.slice(0, 10) : fallback);

const companyFromRow = (r: Row): Company => ({
  id: s(r.id), name: s(r.name), mc: s(r.mc), dot: s(r.dot),
  color: s(r.color) || "#E64A2E", city: s(r.city), dispatchFeePct: n(r.dispatch_fee_pct),
});
const truckFromRow = (r: Row): Truck => ({
  id: s(r.id), unit: s(r.unit), companyId: s(r.company_id),
  equipment: s(r.equipment) as Truck["equipment"],
  status: s(r.status) as Truck["status"], location: s(r.location),
  year: n(r.year), make: s(r.make), insuranceExpiry: dateOr(r.insurance_expiry, "2099-01-01"),
});
const driverFromRow = (r: Row): Driver => ({
  id: s(r.id), name: s(r.name), initials: s(r.initials), companyId: s(r.company_id),
  truckId: s(r.truck_id), phone: s(r.phone), status: s(r.status) as Driver["status"],
  homeBase: s(r.home_base), cdlExpiry: dateOr(r.cdl_expiry, "2099-01-01"),
  medicalExpiry: dateOr(r.medical_expiry, "2099-01-01"), rating: n(r.rating),
});
const loadFromRow = (r: Row): Load => ({
  id: s(r.id), ref: s(r.ref), companyId: s(r.company_id),
  driverId: r.driver_id ? s(r.driver_id) : null,
  truckId: r.truck_id ? s(r.truck_id) : null,
  origin: s(r.origin), destination: s(r.destination),
  pickupDate: dateOr(r.pickup_date, ""), pickupTime: s(r.pickup_time) || "08:00",
  deliveryDate: dateOr(r.delivery_date, dateOr(r.pickup_date, "")),
  rate: n(r.rate), miles: n(r.miles), broker: s(r.broker),
  brokerContact: s(r.broker_contact), equipment: s(r.equipment),
  status: s(r.status) as Load["status"], weight: s(r.weight),
  commodity: s(r.commodity), notes: s(r.notes),
  docs: Array.isArray(r.docs) ? (r.docs as Load["docs"]) : [],
  activity: Array.isArray(r.activity) ? (r.activity as Load["activity"]) : [],
});
const docFromRow = (r: Row): DocRecord => ({
  id: s(r.id), name: s(r.name), kind: s(r.kind) as DocRecord["kind"],
  owner: s(r.owner), status: s(r.status) as DocRecord["status"],
  expires: dateOr(r.expires, "2099-01-01"), size: s(r.size) || "—",
});

const loadToRow = (workspaceId: string, l: Load): Row => ({
  id: l.id, workspace_id: workspaceId, company_id: l.companyId,
  driver_id: l.driverId, truck_id: l.truckId, ref: l.ref,
  origin: l.origin, destination: l.destination,
  pickup_date: l.pickupDate, pickup_time: l.pickupTime,
  delivery_date: l.deliveryDate || null, rate: l.rate, miles: l.miles,
  broker: l.broker, broker_contact: l.brokerContact, equipment: l.equipment,
  status: l.status, weight: l.weight, commodity: l.commodity, notes: l.notes,
  docs: l.docs, activity: l.activity,
});

export async function fetchWorkspaces(): Promise<WorkspaceInfo[]> {
  const { data, error } = await supabase()
    .from("workspace_members")
    .select("role, workspaces(id, name)")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).flatMap((row) => {
    const ws = (row as Row).workspaces as Row | Row[] | null;
    const w = Array.isArray(ws) ? ws[0] : ws;
    return w ? [{ id: s(w.id), name: s(w.name), role: s((row as Row).role) as WorkspaceInfo["role"] }] : [];
  });
}

export async function createWorkspace(name: string): Promise<string> {
  const { data, error } = await supabase().rpc("create_workspace", { workspace_name: name });
  if (error) throw error;
  return s(data);
}

export async function fetchBoard(workspaceId: string): Promise<AppState> {
  const db = supabase();
  const [companies, trucks, drivers, loads, documents] = await Promise.all([
    db.from("companies").select("*").eq("workspace_id", workspaceId).order("created_at"),
    db.from("trucks").select("*").eq("workspace_id", workspaceId).order("created_at"),
    db.from("drivers").select("*").eq("workspace_id", workspaceId).order("created_at"),
    db.from("loads").select("*").eq("workspace_id", workspaceId).order("pickup_date"),
    db.from("documents").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
  ]);
  for (const r of [companies, trucks, drivers, loads, documents]) {
    if (r.error) throw r.error;
  }
  return {
    companies: (companies.data ?? []).map((r) => companyFromRow(r as Row)),
    trucks: (trucks.data ?? []).map((r) => truckFromRow(r as Row)),
    drivers: (drivers.data ?? []).map((r) => driverFromRow(r as Row)),
    loads: (loads.data ?? []).map((r) => loadFromRow(r as Row)),
    documents: (documents.data ?? []).map((r) => docFromRow(r as Row)),
  };
}

export async function saveLoadRow(workspaceId: string, load: Load): Promise<void> {
  const { error } = await supabase().from("loads").upsert(loadToRow(workspaceId, load));
  if (error) throw error;
}

export async function addDocumentRow(workspaceId: string, doc: DocRecord): Promise<void> {
  const { error } = await supabase().from("documents").insert({
    id: doc.id, workspace_id: workspaceId, name: doc.name, kind: doc.kind,
    owner: doc.owner, status: doc.status, expires: doc.expires, size: doc.size,
  });
  if (error) throw error;
}

export async function updateCompanyFee(companyId: string, pct: number): Promise<void> {
  const { error } = await supabase()
    .from("companies").update({ dispatch_fee_pct: pct }).eq("id", companyId);
  if (error) throw error;
}

/** Insert the demo board (4 companies, trucks, drivers, loads, docs) into an empty workspace. */
export async function seedSampleData(workspaceId: string): Promise<void> {
  const db = supabase();
  const seed = seedState();
  const idMap = new Map<string, string>();
  const newId = (old: string) => {
    if (!idMap.has(old)) idMap.set(old, crypto.randomUUID());
    return idMap.get(old)!;
  };

  const must = async (p: PromiseLike<{ error: unknown }>) => {
    const { error } = await p;
    if (error) throw error;
  };

  await must(db.from("companies").insert(seed.companies.map((c) => ({
    id: newId(c.id), workspace_id: workspaceId, name: c.name, mc: c.mc, dot: c.dot,
    color: c.color, city: c.city, dispatch_fee_pct: c.dispatchFeePct,
  }))));
  await must(db.from("trucks").insert(seed.trucks.map((t) => ({
    id: newId(t.id), workspace_id: workspaceId, company_id: newId(t.companyId),
    unit: t.unit, equipment: t.equipment, status: t.status, location: t.location,
    year: t.year, make: t.make, insurance_expiry: t.insuranceExpiry,
  }))));
  await must(db.from("drivers").insert(seed.drivers.map((d) => ({
    id: newId(d.id), workspace_id: workspaceId, company_id: newId(d.companyId),
    truck_id: newId(d.truckId), name: d.name, initials: d.initials, phone: d.phone,
    status: d.status, home_base: d.homeBase, cdl_expiry: d.cdlExpiry,
    medical_expiry: d.medicalExpiry, rating: d.rating,
  }))));
  await must(db.from("loads").insert(seed.loads.map((l) => loadToRow(workspaceId, {
    ...l, id: newId(l.id), companyId: newId(l.companyId),
    driverId: l.driverId ? newId(l.driverId) : null,
    truckId: l.truckId ? newId(l.truckId) : null,
  }))));
  await must(db.from("documents").insert(seed.documents.map((d) => ({
    id: newId(d.id), workspace_id: workspaceId, name: d.name, kind: d.kind,
    owner: d.owner, status: d.status, expires: d.expires, size: d.size,
  }))));
}

const BOARD_TABLES = ["companies", "trucks", "drivers", "loads", "documents"] as const;

/** Call onChange whenever anyone in the workspace changes board data. Returns unsubscribe. */
export function subscribeBoard(workspaceId: string, onChange: () => void): () => void {
  const db = supabase();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const debounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onChange, 350);
  };
  const channel = db.channel(`board-${workspaceId}`);
  for (const table of BOARD_TABLES) {
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` },
      debounced
    );
  }
  channel.subscribe();
  return () => {
    if (timer) clearTimeout(timer);
    void db.removeChannel(channel);
  };
}
