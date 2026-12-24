// A small menu for the assistant's tests.
import { BUSINESS } from "../business";
import type { MenuItem } from "../menu";
import type { Setting } from "./types";

let next = 0;
export const item = (
  section: string,
  name: string,
  price: number,
  description: string,
  tags: string[] = [],
  allergens: string[] = [],
  available = true,
): MenuItem => ({
  id: `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
  section,
  name,
  price_minor: price * 100,
  description,
  tags,
  allergens,
  available,
});

export const menu = [
  item("Starters", "Spicy Fried Plantain", 5, "Ripe plantain in pepper sauce", [
    "spicy",
    "vegan",
    "popular",
  ]),
  item(
    "Starters",
    "Crispy Chicken Wings",
    8,
    "Breaded wings with honey glaze",
    [],
    ["gluten", "egg"],
  ),
  item("Starters", "Garden Salad", 5, "Lettuce, tomato and avocado", ["vegan", "gluten-free"]),
  item("Mains", "Grilled Chicken with Jollof", 14, "Chicken leg on smoky tomato rice", [
    "popular",
    "kids",
  ]),
  item(
    "Mains",
    "Palm Butter with Rice",
    15,
    "Palm nut stew with beef and smoked fish",
    [],
    ["fish"],
  ),
  item(
    "Mains",
    "Cassava Leaf with Rice",
    13,
    "Pounded leaves with chicken and smoked fish",
    ["spicy"],
    ["fish"],
  ),
  item(
    "Mains",
    "Beef Burger",
    12,
    "Beef patty, cheddar and onion, with fries",
    [],
    ["gluten", "dairy", "sesame"],
  ),
  item(
    "Mains",
    "Grilled Snapper",
    17,
    "Whole red snapper with pepper sauce",
    ["spicy"],
    ["fish"],
    false,
  ),
  item("Desserts", "Kanya", 4, "Roasted peanuts, rice flour and sugar", ["vegan"], ["peanut"]),
  item("Drinks", "Ginger Beer", 3, "Brewed here, with lime", ["vegan"]),
  item("Drinks", "Club Beer", 4, "Liberian lager", ["alcoholic"], ["gluten"]),
];
export const setting: Setting = {
  orgName: "Corex Restaurant and Bar",
  currency: "USD",
  words: BUSINESS.restaurant,
  menu,
  card: "You have 3 stamps. One more visit, and the next one is 50% off.",
};
export const id = (name: string) => menu.find((m) => m.name === name)?.id ?? "";
