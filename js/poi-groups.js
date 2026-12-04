/**
 * Top-level groups for the All filter list.
 * Categories stay in the GTAVIMap group they were published with, then fold
 * into a short set of headings so the list is easier to scan.
 */

const ACTIVITIES = new Set([
  "missions",
  "activities",
  "stunts",
  "racing",
  "random_encounters",
  "robberies",
  "illegal_operations",
  "sports",
]);

const PLACES = new Set(["points_of_interest", "locations", "food_drink", "style"]);

const PLACE_KEYS = new Set([
  "native_world_bus_stops",
  "native_region_car_washes",
  "native_region_electric_chargers",
  "ferry_terminals",
  "native_world_fuel_pumps",
  "garages",
  "gas_stations",
  "native_mod_shops",
  "native_pay_n_spray",
  "purchasable_garages",
  "train_stations",
]);

const SPAWN_KEYS = new Set([
  "moses_vehicles",
  "randy_vehicles",
  "rental_vehicles",
  "standout_vehicles",
  "native_vehicle_spawns",
]);

const BIKES = new Set(["native_vehicle_bicycles", "native_vehicle_motorbikes", "native_vehicle_quadbikes"]);
const AIRCRAFT = new Set(["native_vehicle_helicopters", "native_vehicle_planes", "native_vehicle_drones"]);
const INDUSTRIAL = new Set([
  "native_vehicle_industrial",
  "native_vehicle_utility",
  "native_vehicle_trucks",
  "native_vehicle_vans",
  "native_vehicle_bus",
  "native_vehicle_law",
  "native_vehicle_other",
]);

const CAR_CLASS_LABEL = {
  classic: "Classic",
  compact: "Compacts",
  convertible: "Convertibles",
  coupe: "Coupes",
  custom: "Custom",
  electric: "Electric",
  hyper: "Hyper",
  luxury: "Luxury",
  muscle: "Muscle",
  off_road: "Off-road",
  pickup: "Pickups",
  sedan: "Sedans",
  sport: "Sports",
  sport_classic: "Sport classics",
  suv: "SUVs",
  super: "Super",
  unique: "Unique",
  spawns: "Spawns",
};

const TOPS = [
  { id: "collectibles", label: "Collectibles" },
  { id: "activities", label: "Activities and missions" },
  { id: "places", label: "Places and services" },
  { id: "explore", label: "Exploration and easter eggs" },
  { id: "vehicles", label: "Vehicles" },
];

const VEHICLE_CHILDREN = [
  { id: "cars", label: "Cars" },
  { id: "bikes", label: "Bikes" },
  { id: "boats", label: "Boats" },
  { id: "aircraft", label: "Aircraft" },
  { id: "industrial", label: "Industrial and utility" },
  { id: "trailers", label: "Trailers" },
];

function byName(a, b) {
  return a.name.localeCompare(b.name, "en-GB") || a.key.localeCompare(b.key);
}

function placeOf(category) {
  const group = category.group;
  if (group === "collectible_cards" || group === "waink_locations") return { top: "collectibles" };
  if (ACTIVITIES.has(group)) return { top: "activities" };
  if (PLACES.has(group) || PLACE_KEYS.has(category.key)) return { top: "places" };
  if (group === "exploration" || group === "easter_eggs") return { top: "explore" };
  if (group.startsWith("native_vehicle_cars_") || group === "native_vehicle_unique" || SPAWN_KEYS.has(category.key)) {
    let classId = "spawns";
    if (group.startsWith("native_vehicle_cars_")) classId = group.slice("native_vehicle_cars_".length);
    else if (group === "native_vehicle_unique") classId = "unique";
    return { top: "vehicles", child: "cars", classId };
  }
  if (BIKES.has(group)) return { top: "vehicles", child: "bikes" };
  if (group === "native_vehicle_boats") return { top: "vehicles", child: "boats" };
  if (AIRCRAFT.has(group)) return { top: "vehicles", child: "aircraft" };
  if (INDUSTRIAL.has(group)) return { top: "vehicles", child: "industrial" };
  if (group === "native_vehicle_trailers") return { top: "vehicles", child: "trailers" };
  return null;
}

function leaf(id, label, categories, counts) {
  const rows = categories
    .map((category) => ({ key: category.key, name: category.name, count: counts.get(category.key) || 0 }))
    .sort(byName);
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  return { id, label, count, categories: rows, children: null };
}

/**
 * @param {Array<{key: string, name: string, group: string}>} categories
 * @param {Array<{categoryKey: string, name: string}>} items
 * @param {string} query
 */
export function groupPois(categories, items, query) {
  const needle = String(query || "").trim().toLowerCase();
  const counts = new Map();
  const named = new Set();
  for (const item of items) {
    counts.set(item.categoryKey, (counts.get(item.categoryKey) || 0) + 1);
    if (needle && String(item.name || "").toLowerCase().includes(needle)) named.add(item.categoryKey);
  }
  const usable = categories.filter((category) => counts.get(category.key));
  const buckets = new Map();
  const missing = [];
  for (const category of usable) {
    const place = placeOf(category);
    if (!place) {
      if (!needle || category.name.toLowerCase().includes(needle) || named.has(category.key)) missing.push(category.key);
      continue;
    }
    const haystack = [
      category.name,
      place.top,
      place.child,
      place.classId,
      place.top === "explore" ? "exploration easter" : "",
      place.top === "places" ? "services" : "",
      place.child === "industrial" ? "utility" : "",
      category.group === "waink_locations" ? "waink" : "",
      category.group === "collectible_cards" ? "cards" : "",
    ].join(" ").toLowerCase();
    const matches = !needle || haystack.includes(needle) || named.has(category.key);
    if (!matches) continue;
    const list = buckets.get(place.top) || [];
    list.push({ category, place });
    buckets.set(place.top, list);
  }

  const groups = [];
  for (const top of TOPS) {
    const rows = buckets.get(top.id) || [];
    if (!rows.length) continue;
    if (top.id !== "vehicles") {
      groups.push(leaf(top.id, top.label, rows.map((row) => row.category), counts));
      continue;
    }
    const children = [];
    for (const child of VEHICLE_CHILDREN) {
      const mine = rows.filter((row) => row.place.child === child.id);
      if (!mine.length) continue;
      if (child.id !== "cars") {
        children.push({ ...leaf(`vehicles-${child.id}`, child.label, mine.map((row) => row.category), counts), depth: 1 });
        continue;
      }
      const byClass = new Map();
      for (const row of mine) {
        const id = row.place.classId;
        const list = byClass.get(id) || [];
        list.push(row.category);
        byClass.set(id, list);
      }
      const classes = [...byClass.entries()]
        .map(([id, list]) => ({
          ...leaf(`vehicles-cars-${id}`, CAR_CLASS_LABEL[id] || id.replaceAll("_", " "), list, counts),
          depth: 2,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
      const count = classes.reduce((sum, entry) => sum + entry.count, 0);
      children.push({
        id: "vehicles-cars",
        label: "Cars",
        count,
        categories: null,
        children: classes,
        depth: 1,
      });
    }
    const count = children.reduce((sum, entry) => sum + entry.count, 0);
    groups.push({ id: "vehicles", label: "Vehicles", count, categories: null, children, depth: 0 });
  }
  for (const group of groups) if (group.depth == null) group.depth = 0;
  return { groups, missing, filtering: Boolean(needle) };
}
