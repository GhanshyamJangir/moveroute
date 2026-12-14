export const sizes = { "Studio": 2300, "1 BHK": 3500, "2 BHK": 5400, "3 BHK": 7900, "4+ BHK": 11200, "Office": 12500 };
export const itemRates = { Sofa: 550, Bed: 450, Wardrobe: 700, Refrigerator: 450, "Washing machine": 350 };
export const steps = ["New enquiry", "Survey scheduled", "Quote shared", "Confirmed", "Picked up", "In transit", "Delivered"];
export const slots = ["09:00–11:00", "11:00–13:00", "14:00–16:00", "16:00–18:00"];

export function getEstimate({ size, distance, pickupFloor, dropFloor, pickupLift, dropLift, items }) {
  const km = Number(distance);
  const floors = [Number(pickupFloor), Number(dropFloor)];
  if (!Object.hasOwn(sizes, size) || !Number.isInteger(km) || km < 1 || km > 4500 ||
      floors.some(floor => !Number.isInteger(floor) || floor < 0 || floor > 40)) return null;
  let bulky = 0;
  for (const [item, rate] of Object.entries(itemRates)) {
    const count = Number(items?.[item] ?? 0);
    if (!Number.isInteger(count) || count < 0 || count > 20) return null;
    bulky += count * rate;
  }
  const transport = 1050 + km * (km > 80 ? 19 : 24);
  const packing = Math.round(sizes[size] * 0.63) + bulky;
  const handling = Math.round(sizes[size] * 0.37) + (pickupLift ? 0 : floors[0] * 280) + (dropLift ? 0 : floors[1] * 280);
  const total = transport + packing + handling;
  return { transport, packing, handling, low: Math.floor(total * 0.9 / 100) * 100, high: Math.ceil(total * 1.22 / 100) * 100 };
}
