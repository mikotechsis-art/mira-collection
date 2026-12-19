import type { ArtName } from "./art";

export type Product = {
  id: string;
  name: string;
  type: string;
  price: number;
  art?: ArtName; // the drawing used until there is a photo
  colors: Record<string, string>;
  sizes?: string[];
  about: string;
  photo?: string;
  stock?: Record<string, number>; // pieces left by size, for items from the inventory
};
export type LookPiece = { id: string; color: string; x: number; y: number; w: number; from: [number, number, number] };

// ─────────────────────────────────────────────────────────────
//  EDIT BELOW to change the shop.
// ─────────────────────────────────────────────────────────────
export const SHOP = {
  name: "Mira Collection", // shop name
  phone: "",          // shown to customers, e.g. "+251 900 000 000"
  currency: "Br",
  timeZone: "Africa/Addis_Ababa",
  sample: true,       // set to false once products and prices are real
};

// Real photo: put it in public/photos and add  photo: "/photos/dress.jpg"
// Never reuse an id for a different product.
export const PRODUCTS: Product[] = [
  { id: "slip-dress", name: "Slip dress", type: "Clothes", price: 2400, art: "dress", colors: { Raspberry: "#c8124f", Cobalt: "#1d49cf", Marigold: "#f0a010" }, sizes: ["S", "M", "L", "XL"], about: "Thin straps and a soft V neck. Falls just below the knee." },
  { id: "shoulder-bag", name: "Crescent shoulder bag", type: "Bags", price: 1800, art: "bag", colors: { Marigold: "#f0a010", Plum: "#641343", Cobalt: "#1d49cf" }, about: "Sits under the arm. Fits a phone, keys and a small wallet." },
  { id: "puff-blouse", name: "Puff sleeve blouse", type: "Clothes", price: 1500, art: "blouse", colors: { Petal: "#f48fae", Tangerine: "#e8500f", Violet: "#7440d6" }, sizes: ["S", "M", "L", "XL"], about: "Round neck, full sleeves and gathered cuffs." },
  { id: "lipstick", name: "Velvet lipstick", type: "Beauty", price: 650, art: "lipstick", colors: { "Red pepper": "#c4161c", Berry: "#8e1245", Rosewood: "#b4555a", Cocoa: "#6b2a22" }, about: "Try the shades on different skin tones lower down the page." },
  { id: "wide-trousers", name: "Wide-leg trousers", type: "Clothes", price: 1900, art: "trousers", colors: { Violet: "#7440d6", Raspberry: "#c8124f", Cocoa: "#70402f" }, sizes: ["S", "M", "L", "XL"], about: "High waist, loose leg, full length." },
  { id: "sunglasses", name: "Cat-eye sunglasses", type: "Accessories", price: 900, art: "glasses", colors: { Plum: "#641343", Tangerine: "#e8500f", Petal: "#f48fae" }, about: "Wide frame with a lifted corner and dark lenses." },
  { id: "pleated-skirt", name: "Pleated skirt", type: "Clothes", price: 1700, art: "skirt", colors: { Tangerine: "#e8500f", Petal: "#f48fae", Plum: "#641343" }, sizes: ["S", "M", "L", "XL"], about: "Narrow pleats that open when you walk. Midi length." },
  { id: "drop-earrings", name: "Drop earrings", type: "Accessories", price: 550, art: "earrings", colors: { Pearl: "#f3e3e0", Raspberry: "#c8124f", Cobalt: "#1d49cf" }, about: "A round drop on a gold-tone hook. Sold as a pair." },
  { id: "blazer", name: "Relaxed blazer", type: "Clothes", price: 3200, art: "blazer", colors: { Cobalt: "#1d49cf", Raspberry: "#c8124f", Cocoa: "#70402f" }, sizes: ["S", "M", "L", "XL"], about: "Single button, long line, easy shoulder." },
  { id: "blush", name: "Powder blush", type: "Beauty", price: 750, art: "blush", colors: { Petal: "#ee7d9b", Apricot: "#ee8560", Berry: "#a8285c" }, about: "Pressed powder in a compact with a mirror." },
  { id: "scrunchie", name: "Big scrunchie", type: "Accessories", price: 250, art: "scrunchie", colors: { Petal: "#f48fae", Violet: "#7440d6", Marigold: "#f0a010" }, about: "Oversized, with a soft hold for thick hair." },
  { id: "nail-polish", name: "Gloss nail polish", type: "Beauty", price: 350, art: "polish", colors: { Raspberry: "#c8124f", Tangerine: "#e8500f", Violet: "#7440d6" }, about: "High-shine colour with a wide brush." },
];

// The outfit that puts itself together as you scroll.
// x, y and w are % of the stage. from = [x, y, rotation] it flies in from.
export const LOOK: LookPiece[] = [
  { id: "pleated-skirt", color: "Tangerine", x: 22, y: 34, w: 56, from: [-70, 60, -50] },
  { id: "puff-blouse", color: "Petal", x: 21, y: -4, w: 58, from: [60, -55, 40] },
  { id: "shoulder-bag", color: "Marigold", x: 73, y: 50, w: 27, from: [60, 40, 70] },
  { id: "sunglasses", color: "Plum", x: -2, y: 2, w: 27, from: [-50, -40, -80] },
  { id: "lipstick", color: "Red pepper", x: 2, y: 54, w: 23, from: [-60, 50, 120] },
];

export const byId = (id: string) => PRODUCTS.find((p) => p.id === id);
/** Whole Br, rounded the same way above and below 0. */
export const br = (n: number) => money(Math.sign(n) * Math.round(Math.abs(n)) || 0);
export const money = (n: number) => `${n.toLocaleString("en-US")} ${SHOP.currency}`;
