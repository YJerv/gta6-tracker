/**
 * Filter groups for the All list.
 * One subgroup under each top group, then the categories themselves.
 * Counts are place counts, and every published category is placed once.
 */

const TOPS = [
  { id: "collectibles", label: "Collectibles" },
  { id: "activities", label: "Activities and missions" },
  { id: "places", label: "Places and services" },
  { id: "explore", label: "Exploration and easter eggs" },
  { id: "vehicles", label: "Vehicles" },
];

const SUB_LABEL = {
  "collectibles-cards": "Cards",
  "collectibles-waink": "Waink",
  "activities-missions": "Missions",
  "activities-side": "Side activities",
  "activities-races": "Races and stunts",
  "activities-crime": "Robberies and crime",
  "activities-encounters": "Random encounters",
  "places-food": "Food and drink",
  "places-shops": "Shops and style",
  "places-fuel": "Fuel and transport",
  "places-poi": "Points of interest",
  "places-garages": "Garages and workshops",
  "explore-treasures": "Treasures",
  "explore-reading": "Reading",
  "explore-art": "Street art",
  "explore-eggs": "Easter eggs",
  "vehicles-aircraft-seaplanes": "Aircraft: Seaplanes",
  "vehicles-aircraft-helicopters": "Aircraft: Helicopters",
  "vehicles-aircraft-light": "Aircraft: Light planes",
  "vehicles-aircraft-jets": "Aircraft: Jets",
  "vehicles-aircraft-military": "Aircraft: Military aircraft",
  "vehicles-aircraft-drones": "Aircraft: Drones",
  "vehicles-aircraft-other": "Aircraft: Other aircraft",
  "vehicles-bikes-bicycles": "Bikes: Bicycles",
  "vehicles-bikes-motorbikes": "Bikes: Motorbikes",
  "vehicles-bikes-quads": "Bikes: Quad bikes",
  "vehicles-boats-airboats": "Boats: Airboats",
  "vehicles-boats-inflatables": "Boats: Inflatables",
  "vehicles-boats-jetskis": "Boats: Jet skis",
  "vehicles-boats-kayaks": "Boats: Kayaks",
  "vehicles-boats-other": "Boats: Other boats",
  "vehicles-cars-classic": "Cars: Classic",
  "vehicles-cars-compact": "Cars: Compacts",
  "vehicles-cars-convertible": "Cars: Convertibles",
  "vehicles-cars-coupe": "Cars: Coupes",
  "vehicles-cars-custom": "Cars: Custom",
  "vehicles-cars-electric": "Cars: Electric",
  "vehicles-cars-hyper": "Cars: Hyper",
  "vehicles-cars-luxury": "Cars: Luxury",
  "vehicles-cars-muscle": "Cars: Muscle",
  "vehicles-cars-off_road": "Cars: Off-road",
  "vehicles-cars-pickup": "Cars: Pickups",
  "vehicles-cars-sedan": "Cars: Sedans",
  "vehicles-cars-sport": "Cars: Sports",
  "vehicles-cars-sport_classic": "Cars: Sport classics",
  "vehicles-cars-suv": "Cars: SUVs",
  "vehicles-cars-super": "Cars: Super",
  "vehicles-cars-unique": "Cars: Unique",
  "vehicles-cars-spawns": "Cars: Spawns",
  "vehicles-industrial-bus": "Industrial: Buses",
  "vehicles-industrial-plant": "Industrial: Plant",
  "vehicles-industrial-law": "Industrial: Law enforcement",
  "vehicles-industrial-other": "Industrial: Other",
  "vehicles-industrial-trucks": "Industrial: Trucks",
  "vehicles-industrial-utility": "Industrial: Utility",
  "vehicles-industrial-vans": "Industrial: Vans",
  "vehicles-trailers": "Trailers",
};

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

const FUEL_KEYS = new Set([
  "native_world_bus_stops",
  "native_region_electric_chargers",
  "ferry_terminals",
  "native_world_fuel_pumps",
  "gas_stations",
  "train_stations",
]);

const GARAGE_KEYS = new Set([
  "native_region_car_washes",
  "garages",
  "native_mod_shops",
  "native_pay_n_spray",
  "purchasable_garages",
]);

const SPAWN_KEYS = new Set([
  "moses_vehicles",
  "randy_vehicles",
  "rental_vehicles",
  "standout_vehicles",
  "native_vehicle_spawns",
]);

const TREASURE_KEYS = new Set([
  "native_cocaine_flamingos",
  "native_doubloons",
  "native_kentons_treasures",
  "native_luxury_watches",
  "native_meteorites",
  "native_scoop_containers",
  "native_underwater_discoveries",
]);

const READING_KEYS = new Set([
  "native_book_swaps",
  "native_reading_collectibles",
  "native_style_magazines",
  "native_tattoo_magazines",
]);

const ART_KEYS = new Set(["native_1010_murals", "native_ahol_street_art"]);

const ODD_KEYS = new Set(["native_meditations", "native_unique_playlists", "native_wyman_cars"]);

const INDUSTRIAL_SUB = {
  native_vehicle_bus: "vehicles-industrial-bus",
  native_vehicle_industrial: "vehicles-industrial-plant",
  native_vehicle_law: "vehicles-industrial-law",
  native_vehicle_other: "vehicles-industrial-other",
  native_vehicle_trucks: "vehicles-industrial-trucks",
  native_vehicle_utility: "vehicles-industrial-utility",
  native_vehicle_vans: "vehicles-industrial-vans",
};

const BIKE_SUB = {
  native_vehicle_bicycles: "vehicles-bikes-bicycles",
  native_vehicle_motorbikes: "vehicles-bikes-motorbikes",
  native_vehicle_quadbikes: "vehicles-bikes-quads",
};

function byName(a, b) {
  return a.name.localeCompare(b.name, "en-GB") || a.key.localeCompare(b.key);
}

function hasModel(name, word) {
  return new RegExp(`(?:^|[^a-z])${word}(?:[^a-z]|$)`).test(name.toLowerCase());
}

/** Known model words from the published names. Unknown aircraft stay in Other aircraft. */
function aircraftKind(name) {
  if (hasModel(name, "dzy") || hasModel(name, "drone")) return "drones";
  if (hasModel(name, "lazer") || hasModel(name, "buzzard") || hasModel(name, "valkyrie")) return "military";
  if (hasModel(name, "dodo")) return "seaplanes";
  if (hasModel(name, "shamal") || hasModel(name, "nimbus")) return "jets";
  if (hasModel(name, "duster") || hasModel(name, "mallard") || hasModel(name, "mammatus")) return "light";
  if (hasModel(name, "maverick") || hasModel(name, "cargobob") || hasModel(name, "swift") || hasModel(name, "volatus") || hasModel(name, "sparrow")) return "helicopters";
  return null;
}

function boatKind(name) {
  const n = name.toLowerCase();
  if (n.includes("kayak")) return "kayaks";
  if (n.includes("seashark")) return "jetskis";
  if (n.includes("inflatable")) return "inflatables";
  if (n.includes("airboat")) return "airboats";
  return "other";
}

function sub(id) {
  return { sub: id, subLabel: SUB_LABEL[id] || id };
}

function placeOf(category) {
  const group = category.group;
  const name = category.name || "";
  if (group === "collectible_cards") return { top: "collectibles", ...sub("collectibles-cards") };
  if (group === "waink_locations") return { top: "collectibles", ...sub("collectibles-waink") };
  if (group === "missions") return { top: "activities", ...sub("activities-missions") };
  if (group === "activities" || group === "sports") return { top: "activities", ...sub("activities-side") };
  if (group === "racing" || group === "stunts") return { top: "activities", ...sub("activities-races") };
  if (group === "robberies" || group === "illegal_operations") return { top: "activities", ...sub("activities-crime") };
  if (group === "random_encounters") return { top: "activities", ...sub("activities-encounters") };
  if (group === "food_drink") return { top: "places", ...sub("places-food") };
  if (group === "style" || group === "locations") return { top: "places", ...sub("places-shops") };
  if (FUEL_KEYS.has(category.key)) return { top: "places", ...sub("places-fuel") };
  if (GARAGE_KEYS.has(category.key)) return { top: "places", ...sub("places-garages") };
  if (group === "points_of_interest") return { top: "places", ...sub("places-poi") };
  if (PLACE_KEYS.has(category.key)) return { top: "places", ...sub("places-poi") };
  if (ART_KEYS.has(category.key)) return { top: "explore", ...sub("explore-art") };
  if (READING_KEYS.has(category.key)) return { top: "explore", ...sub("explore-reading") };
  if (TREASURE_KEYS.has(category.key)) return { top: "explore", ...sub("explore-treasures") };
  if (group === "easter_eggs" || ODD_KEYS.has(category.key)) return { top: "explore", ...sub("explore-eggs") };
  if (group === "exploration") return { top: "explore", ...sub("explore-treasures") };
  if (group === "native_vehicle_boats") return { top: "vehicles", ...sub(`vehicles-boats-${boatKind(name)}`) };
  if (BIKE_SUB[group]) return { top: "vehicles", ...sub(BIKE_SUB[group]) };
  if (group === "native_vehicle_drones") return { top: "vehicles", ...sub("vehicles-aircraft-drones") };
  if (group === "native_vehicle_planes" || group === "native_vehicle_helicopters") {
    return { top: "vehicles", ...sub(`vehicles-aircraft-${aircraftKind(name) || "other"}`) };
  }
  if (group === "native_vehicle_unique") {
    const kind = aircraftKind(name);
    if (kind) return { top: "vehicles", ...sub(`vehicles-aircraft-${kind}`) };
    return { top: "vehicles", ...sub("vehicles-cars-unique") };
  }
  if (group.startsWith("native_vehicle_cars_")) {
    return { top: "vehicles", ...sub(`vehicles-cars-${group.slice("native_vehicle_cars_".length)}`) };
  }
  if (SPAWN_KEYS.has(category.key)) return { top: "vehicles", ...sub("vehicles-cars-spawns") };
  if (INDUSTRIAL_SUB[group]) return { top: "vehicles", ...sub(INDUSTRIAL_SUB[group]) };
  if (group === "native_vehicle_trailers") return { top: "vehicles", ...sub("vehicles-trailers") };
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
    const haystack = [category.name, place.top, place.subLabel, category.group === "waink_locations" ? "waink" : ""].join(" ").toLowerCase();
    if (needle && !haystack.includes(needle) && !named.has(category.key)) continue;
    const list = buckets.get(place.top) || [];
    list.push({ category, place });
    buckets.set(place.top, list);
  }

  const groups = [];
  for (const top of TOPS) {
    const rows = buckets.get(top.id) || [];
    if (!rows.length) continue;
    const bySub = new Map();
    for (const row of rows) {
      const list = bySub.get(row.place.sub) || [];
      list.push(row.category);
      bySub.set(row.place.sub, list);
    }
    const children = [...bySub.entries()]
      .map(([id, list]) => ({ ...leaf(id, SUB_LABEL[id] || id, list, counts), depth: 1 }))
      .sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
    const count = children.reduce((sum, child) => sum + child.count, 0);
    groups.push({ id: top.id, label: top.label, count, categories: null, children, depth: 0 });
  }
  return { groups, missing, filtering: Boolean(needle) };
}

export const GROUP_COLOR = {
  collectibles: "#ff4f9a",
  activities: "#ffb020",
  places: "#5ce1ff",
  explore: "#c9a6ff",
  vehicles: "#ff8a3d",
};

const GROUP_ICON = {
  collectibles: "card",
  activities: "star",
  places: "bag",
  explore: "chest",
  vehicles: "sedan",
};

const SUB_ICON = {
  "collectibles-cards": "card",
  "collectibles-waink": "monument",
  "activities-missions": "star",
  "activities-side": "target",
  "activities-races": "flag",
  "activities-crime": "mask",
  "activities-encounters": "alert",
  "places-food": "burger",
  "places-shops": "bag",
  "places-fuel": "fuel",
  "places-poi": "pin",
  "places-garages": "garage",
  "explore-treasures": "chest",
  "explore-reading": "book",
  "explore-art": "spray",
  "explore-eggs": "egg",
  "vehicles-aircraft-seaplanes": "seaplane",
  "vehicles-aircraft-helicopters": "heli",
  "vehicles-aircraft-light": "plane",
  "vehicles-aircraft-jets": "jet",
  "vehicles-aircraft-military": "fighter",
  "vehicles-aircraft-drones": "drone",
  "vehicles-aircraft-other": "planeUnknown",
  "vehicles-bikes-bicycles": "bicycle",
  "vehicles-bikes-motorbikes": "motorbike",
  "vehicles-bikes-quads": "quad",
  "vehicles-boats-airboats": "airboat",
  "vehicles-boats-inflatables": "inflatable",
  "vehicles-boats-jetskis": "jetski",
  "vehicles-boats-kayaks": "kayak",
  "vehicles-boats-other": "speedboat",
  "vehicles-cars-classic": "classic",
  "vehicles-cars-compact": "compact",
  "vehicles-cars-convertible": "convertible",
  "vehicles-cars-coupe": "coupe",
  "vehicles-cars-custom": "custom",
  "vehicles-cars-electric": "electric",
  "vehicles-cars-hyper": "hyper",
  "vehicles-cars-luxury": "luxury",
  "vehicles-cars-muscle": "muscle",
  "vehicles-cars-off_road": "offroad",
  "vehicles-cars-pickup": "pickup",
  "vehicles-cars-sedan": "sedan",
  "vehicles-cars-sport": "sport",
  "vehicles-cars-sport_classic": "sportclassic",
  "vehicles-cars-suv": "suv",
  "vehicles-cars-super": "super",
  "vehicles-cars-unique": "unique",
  "vehicles-cars-spawns": "spawn",
  "vehicles-industrial-bus": "bus",
  "vehicles-industrial-law": "badge",
  "vehicles-industrial-other": "otherTruck",
  "vehicles-industrial-plant": "digger",
  "vehicles-industrial-trucks": "truck",
  "vehicles-industrial-utility": "utility",
  "vehicles-industrial-vans": "van",
  "vehicles-trailers": "trailer",
};

export function symbolForBranch(id) {
  const top = String(id || "").split("-")[0];
  return {
    icon: SUB_ICON[id] || GROUP_ICON[id] || GROUP_ICON[top] || "pin",
    color: GROUP_COLOR[top] || GROUP_COLOR[id] || GROUP_COLOR.vehicles,
  };
}

export function symbolForCategory(category) {
  const place = placeOf(category);
  if (!place) return symbolForBranch("vehicles");
  return symbolForBranch(place.sub);
}
