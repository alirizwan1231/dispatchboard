// DispatchBoard data layer — typed models + seed data.
// Phase 1 (frontend): everything lives client-side and persists to localStorage.
// Phase 2 (backend): swap `seedState()` / the store actions for API calls;
// the component tree only depends on these types.

export type LoadStatus = "booked" | "in_transit" | "delivered" | "pending" | "issue";
export type TruckStatus = "available" | "on_load" | "maintenance";
export type DriverStatus = "driving" | "available" | "home_time" | "off_duty";

export interface Company {
  id: string;
  name: string;
  mc: string;
  dot: string;
  color: string; // hex dot color
  city: string;
  dispatchFeePct: number;
}

export interface Driver {
  id: string;
  name: string;
  initials: string;
  companyId: string;
  truckId: string;
  phone: string;
  status: DriverStatus;
  homeBase: string;
  cdlExpiry: string;
  medicalExpiry: string;
  rating: number;
}

export interface Truck {
  id: string;
  unit: string;
  companyId: string;
  equipment: "Dry Van" | "Reefer" | "Flatbed" | "Box Truck" | "Power Only" | "Step Deck";
  status: TruckStatus;
  location: string;
  year: number;
  make: string;
  insuranceExpiry: string;
}

export interface LoadDoc {
  kind: "Rate Confirmation" | "BOL" | "POD";
  done: boolean;
}

export interface Load {
  id: string;
  ref: string;
  companyId: string;
  driverId: string | null; // null = pending / unassigned
  truckId: string | null;
  origin: string;
  destination: string;
  pickupDate: string; // ISO yyyy-mm-dd
  pickupTime: string;
  deliveryDate: string;
  rate: number;
  miles: number;
  broker: string;
  brokerContact: string;
  equipment: string;
  status: LoadStatus;
  weight: string;
  commodity: string;
  notes: string;
  docs: LoadDoc[];
  activity: { at: string; text: string }[];
}

export interface DocRecord {
  id: string;
  name: string;
  kind: "Rate Confirmation" | "BOL" | "POD" | "Insurance" | "W9" | "CDL" | "Medical Card";
  owner: string;
  status: "verified" | "pending" | "expiring" | "missing";
  expires: string;
  size: string;
}

export interface AppState {
  companies: Company[];
  drivers: Driver[];
  trucks: Truck[];
  loads: Load[];
  documents: DocRecord[];
}

export const STATUS_META: Record<
  LoadStatus,
  { label: string; pill: string; dot: string; card: string }
> = {
  booked: {
    label: "Booked",
    pill: "bg-[var(--blue-tint)] text-[var(--blue)]",
    dot: "bg-blue-400",
    card: "bg-[var(--card-blue)] border-[var(--border)] border-l-2 border-l-blue-500 hover:border-[var(--border-strong)] hover:border-l-blue-400",
  },
  in_transit: {
    label: "In Transit",
    pill: "bg-[var(--amber-tint)] text-[var(--amber)]",
    dot: "bg-amber-400",
    card: "bg-[var(--card-amber)] border-[var(--border)] border-l-2 border-l-amber-500 hover:border-[var(--border-strong)] hover:border-l-amber-400",
  },
  delivered: {
    label: "Delivered",
    pill: "bg-[var(--green-tint)] text-[var(--green)]",
    dot: "bg-emerald-400",
    card: "bg-[var(--card-green)] border-[var(--border)] border-l-2 border-l-emerald-500 hover:border-[var(--border-strong)] hover:border-l-emerald-400",
  },
  pending: {
    label: "Pending",
    pill: "bg-[var(--zinc-tint)] text-[var(--zinc)]",
    dot: "bg-zinc-400",
    card: "bg-[var(--card)] border-[var(--border)] border-l-2 border-l-zinc-500 hover:border-[var(--border-strong)]",
  },
  issue: {
    label: "Issue",
    pill: "bg-[var(--red-tint)] text-[var(--red)]",
    dot: "bg-red-400",
    card: "bg-[var(--card-red)] border-[var(--border)] border-l-2 border-l-red-500 hover:border-[var(--border-strong)] hover:border-l-red-400",
  },
};

// ---------- date helpers ----------
export function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (x.getDay() + 6) % 7; // Mon=0
  x.setDate(x.getDate() - day);
  return x;
}
export function iso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });

// ---------- seed ----------
export function seedState(): AppState {
  const mon = mondayOf(new Date());
  const d = (offset: number) => iso(addDays(mon, offset));

  const companies: Company[] = [
    { id: "c1", name: "Apex Freight LLC", mc: "MC 1482201", dot: "DOT 3928841", color: "#E64A2E", city: "Dallas, TX", dispatchFeePct: 6 },
    { id: "c2", name: "BlueLine Transport", mc: "MC 1290774", dot: "DOT 3415560", color: "#0284C7", city: "Chicago, IL", dispatchFeePct: 5 },
    { id: "c3", name: "Summit Carriers Inc", mc: "MC 1604418", dot: "DOT 4102937", color: "#D97706", city: "Atlanta, GA", dispatchFeePct: 7 },
    { id: "c4", name: "RedRock Logistics", mc: "MC 1177652", dot: "DOT 3188470", color: "#0F766E", city: "Phoenix, AZ", dispatchFeePct: 6 },
  ];

  const trucks: Truck[] = [
    { id: "t1", unit: "T-112", companyId: "c1", equipment: "Dry Van", status: "on_load", location: "Memphis, TN", year: 2022, make: "Freightliner Cascadia", insuranceExpiry: d(2) },
    { id: "t2", unit: "T-118", companyId: "c1", equipment: "Reefer", status: "on_load", location: "Kansas City, MO", year: 2023, make: "Kenworth T680", insuranceExpiry: d(64) },
    { id: "t3", unit: "T-205", companyId: "c2", equipment: "Dry Van", status: "on_load", location: "Indianapolis, IN", year: 2021, make: "Peterbilt 579", insuranceExpiry: d(41) },
    { id: "t4", unit: "T-210", companyId: "c2", equipment: "Flatbed", status: "available", location: "Chicago, IL", year: 2020, make: "Freightliner Cascadia", insuranceExpiry: d(88) },
    { id: "t5", unit: "T-098", companyId: "c4", equipment: "Dry Van", status: "on_load", location: "El Paso, TX", year: 2022, make: "Volvo VNL 760", insuranceExpiry: d(23) },
    { id: "t6", unit: "T-301", companyId: "c3", equipment: "Reefer", status: "on_load", location: "Charlotte, NC", year: 2023, make: "Kenworth T680", insuranceExpiry: d(120) },
    { id: "t7", unit: "T-307", companyId: "c3", equipment: "Step Deck", status: "maintenance", location: "Atlanta, GA", year: 2019, make: "Peterbilt 389", insuranceExpiry: d(15) },
    { id: "t8", unit: "T-415", companyId: "c1", equipment: "Power Only", status: "available", location: "Fort Worth, TX", year: 2021, make: "International LT", insuranceExpiry: d(52) },
    { id: "t9", unit: "T-220", companyId: "c2", equipment: "Box Truck", status: "available", location: "Milwaukee, WI", year: 2022, make: "Hino L7", insuranceExpiry: d(37) },
    { id: "t10", unit: "T-104", companyId: "c4", equipment: "Flatbed", status: "available", location: "Tucson, AZ", year: 2020, make: "Freightliner Cascadia", insuranceExpiry: d(9) },
  ];

  const drivers: Driver[] = [
    { id: "d1", name: "James Miller", initials: "JM", companyId: "c1", truckId: "t1", phone: "(214) 555-0112", status: "driving", homeBase: "Dallas, TX", cdlExpiry: d(210), medicalExpiry: d(96), rating: 4.9 },
    { id: "d2", name: "Sofia Martinez", initials: "SM", companyId: "c2", truckId: "t3", phone: "(312) 555-0147", status: "driving", homeBase: "Chicago, IL", cdlExpiry: d(340), medicalExpiry: d(180), rating: 5.0 },
    { id: "d3", name: "Andre Kim", initials: "AK", companyId: "c4", truckId: "t5", phone: "(602) 555-0183", status: "driving", homeBase: "Phoenix, AZ", cdlExpiry: d(150), medicalExpiry: d(44), rating: 4.8 },
    { id: "d4", name: "Marcus Reed", initials: "MR", companyId: "c3", truckId: "t6", phone: "(404) 555-0129", status: "driving", homeBase: "Atlanta, GA", cdlExpiry: d(400), medicalExpiry: d(12), rating: 4.7 },
    { id: "d5", name: "Elena Petrova", initials: "EP", companyId: "c1", truckId: "t2", phone: "(469) 555-0161", status: "driving", homeBase: "Fort Worth, TX", cdlExpiry: d(280), medicalExpiry: d(150), rating: 4.9 },
    { id: "d6", name: "David Osei", initials: "DO", companyId: "c2", truckId: "t4", phone: "(773) 555-0198", status: "available", homeBase: "Chicago, IL", cdlExpiry: d(190), medicalExpiry: d(88), rating: 4.6 },
    { id: "d7", name: "Ryan Foster", initials: "RF", companyId: "c3", truckId: "t7", phone: "(678) 555-0134", status: "home_time", homeBase: "Savannah, GA", cdlExpiry: d(260), medicalExpiry: d(130), rating: 4.5 },
    { id: "d8", name: "Lena Brooks", initials: "LB", companyId: "c1", truckId: "t8", phone: "(817) 555-0175", status: "available", homeBase: "Arlington, TX", cdlExpiry: d(320), medicalExpiry: d(200), rating: 4.8 },
  ];

  const docs = (rc: boolean, bol: boolean, pod: boolean): LoadDoc[] => [
    { kind: "Rate Confirmation", done: rc },
    { kind: "BOL", done: bol },
    { kind: "POD", done: pod },
  ];
  const act = (texts: string[]) =>
    texts.map((text, i) => ({ at: `${["Mon", "Tue", "Wed", "Thu", "Fri"][i] ?? "Today"} ${9 + i}:1${i}`, text }));

  const loads: Load[] = [
    { id: "l1", ref: "L-1042", companyId: "c1", driverId: "d1", truckId: "t1", origin: "Dallas, TX", destination: "Atlanta, GA", pickupDate: d(0), pickupTime: "08:00", deliveryDate: d(2), rate: 2850, miles: 781, broker: "TQL", brokerContact: "Sarah Nguyen · (513) 555-0104", equipment: "Dry Van", status: "delivered", weight: "38,400 lb", commodity: "Packaged beverages", notes: "Driver checked in 30 min early. Lumpers paid by broker.", docs: docs(true, true, true), activity: act(["Load booked with TQL", "Picked up in Dallas", "Delivered in Atlanta, POD uploaded"]) },
    { id: "l2", ref: "L-1057", companyId: "c1", driverId: "d1", truckId: "t1", origin: "Atlanta, GA", destination: "Nashville, TN", pickupDate: d(3), pickupTime: "09:30", deliveryDate: d(3), rate: 1150, miles: 250, broker: "Coyote Logistics", brokerContact: "Mike Doyle · (877) 555-0139", equipment: "Dry Van", status: "in_transit", weight: "22,100 lb", commodity: "Auto parts", notes: "Drop trailer at receiver, no live unload.", docs: docs(true, true, false), activity: act(["Load booked", "Picked up, en route to Nashville"]) },
    { id: "l3", ref: "L-1063", companyId: "c1", driverId: "d1", truckId: "t1", origin: "Nashville, TN", destination: "Memphis, TN", pickupDate: d(4), pickupTime: "07:00", deliveryDate: d(4), rate: 780, miles: 212, broker: "CH Robinson", brokerContact: "Jen Park · (800) 555-0172", equipment: "Dry Van", status: "booked", weight: "31,000 lb", commodity: "Paper products", notes: "", docs: docs(true, false, false), activity: act(["Load booked"]) },
    { id: "l4", ref: "L-1038", companyId: "c2", driverId: "d2", truckId: "t3", origin: "Chicago, IL", destination: "Indianapolis, IN", pickupDate: d(1), pickupTime: "10:00", deliveryDate: d(1), rate: 1450, miles: 183, broker: "XPO Logistics", brokerContact: "Tom Alvarez · (855) 555-0120", equipment: "Dry Van", status: "delivered", weight: "27,650 lb", commodity: "Retail goods", notes: "", docs: docs(true, true, true), activity: act(["Load booked", "Delivered same day"]) },
    { id: "l5", ref: "L-1051", companyId: "c2", driverId: "d2", truckId: "t3", origin: "Indianapolis, IN", destination: "Columbus, OH", pickupDate: d(2), pickupTime: "16:20", deliveryDate: d(3), rate: 950, miles: 175, broker: "Echo Global", brokerContact: "Priya Shah · (800) 555-0155", equipment: "Dry Van", status: "in_transit", weight: "19,800 lb", commodity: "Electronics", notes: "High value, seal required.", docs: docs(true, true, false), activity: act(["Load booked", "Picked up in Indianapolis"]) },
    { id: "l6", ref: "L-1071", companyId: "c2", driverId: "d2", truckId: "t3", origin: "Columbus, OH", destination: "Cleveland, OH", pickupDate: d(5), pickupTime: "09:00", deliveryDate: d(5), rate: 1600, miles: 142, broker: "TQL", brokerContact: "Sarah Nguyen · (513) 555-0104", equipment: "Dry Van", status: "booked", weight: "35,200 lb", commodity: "Building materials", notes: "Weekend rate negotiated +$250.", docs: docs(true, false, false), activity: act(["Load booked at weekend rate"]) },
    { id: "l7", ref: "L-1033", companyId: "c4", driverId: "d3", truckId: "t5", origin: "Phoenix, AZ", destination: "Tucson, AZ", pickupDate: d(0), pickupTime: "06:45", deliveryDate: d(0), rate: 800, miles: 116, broker: "Landstar", brokerContact: "Chris Webb · (904) 555-0118", equipment: "Dry Van", status: "delivered", weight: "24,300 lb", commodity: "Furniture", notes: "", docs: docs(true, true, true), activity: act(["Delivered, POD signed"]) },
    { id: "l8", ref: "L-1049", companyId: "c4", driverId: "d3", truckId: "t5", origin: "Tucson, AZ", destination: "El Paso, TX", pickupDate: d(2), pickupTime: "11:30", deliveryDate: d(3), rate: 2100, miles: 320, broker: "Coyote Logistics", brokerContact: "Mike Doyle · (877) 555-0139", equipment: "Dry Van", status: "delivered", weight: "40,100 lb", commodity: "Copper wire spools", notes: "", docs: docs(true, true, true), activity: act(["Load booked", "Delivered in El Paso"]) },
    { id: "l9", ref: "L-1066", companyId: "c4", driverId: "d3", truckId: "t5", origin: "El Paso, TX", destination: "San Antonio, TX", pickupDate: d(4), pickupTime: "15:00", deliveryDate: d(5), rate: 1900, miles: 550, broker: "CH Robinson", brokerContact: "Jen Park · (800) 555-0172", equipment: "Dry Van", status: "issue", weight: "33,700 lb", commodity: "Machinery parts", notes: "Shipper delayed loading 3 hrs. Detention requested from broker.", docs: docs(true, true, false), activity: act(["Load booked", "Shipper delay reported, detention requested"]) },
    { id: "l10", ref: "L-1044", companyId: "c3", driverId: "d4", truckId: "t6", origin: "Atlanta, GA", destination: "Charlotte, NC", pickupDate: d(1), pickupTime: "05:30", deliveryDate: d(1), rate: 1320, miles: 245, broker: "ArcBest", brokerContact: "Dana Cole · (479) 555-0141", equipment: "Reefer", status: "delivered", weight: "36,900 lb", commodity: "Frozen foods -10F", notes: "Temp logger required.", docs: docs(true, true, true), activity: act(["Delivered, temp log clean"]) },
    { id: "l11", ref: "L-1059", companyId: "c3", driverId: "d4", truckId: "t6", origin: "Charlotte, NC", destination: "Raleigh, NC", pickupDate: d(3), pickupTime: "08:15", deliveryDate: d(3), rate: 1100, miles: 165, broker: "Echo Global", brokerContact: "Priya Shah · (800) 555-0155", equipment: "Reefer", status: "in_transit", weight: "29,400 lb", commodity: "Dairy products 36F", notes: "", docs: docs(true, true, false), activity: act(["Picked up in Charlotte"]) },
    { id: "l12", ref: "L-1074", companyId: "c3", driverId: "d4", truckId: "t6", origin: "Raleigh, NC", destination: "Richmond, VA", pickupDate: d(6), pickupTime: "12:00", deliveryDate: d(6), rate: 1850, miles: 168, broker: "TQL", brokerContact: "Sarah Nguyen · (513) 555-0104", equipment: "Reefer", status: "booked", weight: "34,000 lb", commodity: "Produce 38F", notes: "Sunday premium rate.", docs: docs(true, false, false), activity: act(["Load booked"]) },
    { id: "l13", ref: "L-1040", companyId: "c1", driverId: "d5", truckId: "t2", origin: "Fort Worth, TX", destination: "Kansas City, MO", pickupDate: d(1), pickupTime: "07:20", deliveryDate: d(2), rate: 2400, miles: 550, broker: "XPO Logistics", brokerContact: "Tom Alvarez · (855) 555-0120", equipment: "Reefer", status: "delivered", weight: "41,200 lb", commodity: "Meat products 28F", notes: "", docs: docs(true, true, true), activity: act(["Delivered in Kansas City"]) },
    { id: "l14", ref: "L-1061", companyId: "c1", driverId: "d5", truckId: "t2", origin: "Kansas City, MO", destination: "St. Louis, MO", pickupDate: d(4), pickupTime: "10:45", deliveryDate: d(4), rate: 1250, miles: 248, broker: "Landstar", brokerContact: "Chris Webb · (904) 555-0118", equipment: "Reefer", status: "booked", weight: "30,500 lb", commodity: "Beverages 40F", notes: "", docs: docs(true, false, false), activity: act(["Load booked"]) },
    { id: "l15", ref: "L-1078", companyId: "c2", driverId: "d6", truckId: "t4", origin: "Chicago, IL", destination: "Milwaukee, WI", pickupDate: d(5), pickupTime: "08:00", deliveryDate: d(5), rate: 920, miles: 92, broker: "Coyote Logistics", brokerContact: "Mike Doyle · (877) 555-0139", equipment: "Flatbed", status: "booked", weight: "44,000 lb", commodity: "Steel coils, tarped", notes: "Chains + straps, 8ft drop tarps.", docs: docs(true, false, false), activity: act(["Load booked"]) },
    // Pending / unassigned
    { id: "l16", ref: "L-1081", companyId: "c2", driverId: null, truckId: null, origin: "Chicago, IL", destination: "Detroit, MI", pickupDate: d(4), pickupTime: "10:00", deliveryDate: d(5), rate: 1900, miles: 283, broker: "TQL", brokerContact: "Sarah Nguyen · (513) 555-0104", equipment: "Dry Van", status: "pending", weight: "28,000 lb", commodity: "Packaging", notes: "Needs driver by Friday morning.", docs: docs(true, false, false), activity: act(["Load offered, awaiting assignment"]) },
    { id: "l17", ref: "L-1083", companyId: "c1", driverId: null, truckId: null, origin: "Memphis, TN", destination: "St. Louis, MO", pickupDate: d(5), pickupTime: "09:30", deliveryDate: d(5), rate: 1600, miles: 284, broker: "CH Robinson", brokerContact: "Jen Park · (800) 555-0172", equipment: "Dry Van", status: "pending", weight: "32,400 lb", commodity: "Consumer goods", notes: "", docs: docs(false, false, false), activity: act(["Load offered"]) },
    { id: "l18", ref: "L-1085", companyId: "c4", driverId: null, truckId: null, origin: "Oklahoma City, OK", destination: "Tulsa, OK", pickupDate: d(6), pickupTime: "13:00", deliveryDate: d(6), rate: 950, miles: 106, broker: "Echo Global", brokerContact: "Priya Shah · (800) 555-0155", equipment: "Flatbed", status: "pending", weight: "39,000 lb", commodity: "Pipe, no tarp", notes: "", docs: docs(false, false, false), activity: act(["Load offered"]) },
    { id: "l19", ref: "L-1088", companyId: "c3", driverId: null, truckId: null, origin: "Savannah, GA", destination: "Jacksonville, FL", pickupDate: d(6), pickupTime: "07:30", deliveryDate: d(6), rate: 1400, miles: 139, broker: "ArcBest", brokerContact: "Dana Cole · (479) 555-0141", equipment: "Step Deck", status: "pending", weight: "42,500 lb", commodity: "Excavator, permits included", notes: "Oversize permit paid by broker.", docs: docs(true, false, false), activity: act(["Load offered"]) },
  ];

  const documents: DocRecord[] = [
    { id: "doc1", name: "Insurance Certificate — T-112", kind: "Insurance", owner: "Apex Freight LLC", status: "expiring", expires: d(2), size: "412 KB" },
    { id: "doc2", name: "Medical Card — Marcus Reed", kind: "Medical Card", owner: "Summit Carriers Inc", status: "expiring", expires: d(12), size: "188 KB" },
    { id: "doc3", name: "Rate Confirmation — L-1042", kind: "Rate Confirmation", owner: "TQL", status: "verified", expires: d(90), size: "96 KB" },
    { id: "doc4", name: "POD — L-1040 Kansas City", kind: "POD", owner: "Elena Petrova", status: "verified", expires: d(365), size: "1.2 MB" },
    { id: "doc5", name: "BOL — L-1051 Indianapolis", kind: "BOL", owner: "Sofia Martinez", status: "pending", expires: d(365), size: "640 KB" },
    { id: "doc6", name: "W9 — BlueLine Transport", kind: "W9", owner: "BlueLine Transport", status: "verified", expires: d(400), size: "74 KB" },
    { id: "doc7", name: "CDL — Andre Kim", kind: "CDL", owner: "RedRock Logistics", status: "verified", expires: d(150), size: "220 KB" },
    { id: "doc8", name: "POD — L-1066 El Paso", kind: "POD", owner: "Andre Kim", status: "missing", expires: d(0), size: "—" },
    { id: "doc9", name: "Insurance Certificate — T-104", kind: "Insurance", owner: "RedRock Logistics", status: "expiring", expires: d(9), size: "398 KB" },
    { id: "doc10", name: "Rate Confirmation — L-1081", kind: "Rate Confirmation", owner: "TQL", status: "pending", expires: d(30), size: "88 KB" },
  ];

  return { companies, drivers, trucks, loads, documents };
}
