// The kind of business, and the words its guests and staff see. The stamp card works the
// same everywhere; only words, the icon on a stamp and the QR code places differ.

export type BusinessKind = "restaurant" | "cafe" | "salon" | "shop" | "hotel" | "garage";

export type Words = {
  /** Shown in Settings. */
  label: string;
  /** What Settings says changes. */
  uses: string;
  visit: string;
  visits: string;
  /** "Bill" or "Receipt": the amount the staff member types. */
  bill: string;
  /** Where a QR code stands. */
  place: string;
  places: string;
  menu: string;
  /** One line of the menu or price list. */
  item: string;
  items: string;
  /** The person who adds the stamp, as a role ("Waiter") and in a sentence ("your waiter"). */
  staff: string;
  /** Start of the welcome: "Eat with us, and the 5th visit is half price." */
  invite: string;
};

export const BUSINESS: Record<BusinessKind, Words> = {
  restaurant: {
    label: "Restaurant or bar",
    uses: "Visit, bill, table, menu",
    visit: "visit",
    visits: "visits",
    bill: "bill",
    place: "table",
    places: "tables",
    menu: "Menu",
    item: "dish",
    items: "dishes",
    staff: "Waiter",
    invite: "Eat with us",
  },
  cafe: {
    label: "Café or bakery",
    uses: "Visit, order, table, menu",
    visit: "visit",
    visits: "visits",
    bill: "order",
    place: "table",
    places: "tables",
    menu: "Menu",
    item: "item",
    items: "items",
    staff: "Cashier",
    invite: "Drop in",
  },
  salon: {
    label: "Salon or barber",
    uses: "Visit, bill, chair, price list",
    visit: "visit",
    visits: "visits",
    bill: "bill",
    place: "chair",
    places: "chairs",
    menu: "Prices",
    item: "service",
    items: "services",
    staff: "Stylist",
    invite: "Look your best with us",
  },
  shop: {
    label: "Shop",
    uses: "Purchase, receipt, counter, products",
    visit: "purchase",
    visits: "purchases",
    bill: "receipt",
    place: "counter",
    places: "counters",
    menu: "Products",
    item: "product",
    items: "products",
    staff: "Cashier",
    invite: "Shop with us",
  },
  hotel: {
    label: "Hotel or guesthouse",
    uses: "Stay, bill, room, services",
    visit: "stay",
    visits: "stays",
    bill: "bill",
    place: "room",
    places: "rooms",
    menu: "Services",
    item: "service",
    items: "services",
    staff: "Receptionist",
    invite: "Stay with us",
  },
  garage: {
    label: "Car wash or garage",
    uses: "Visit, bill, counter, price list",
    visit: "visit",
    visits: "visits",
    bill: "bill",
    place: "counter",
    places: "counters",
    menu: "Prices",
    item: "service",
    items: "services",
    staff: "Attendant",
    invite: "Bring your car to us",
  },
};

export const BUSINESS_KINDS = Object.keys(BUSINESS) as BusinessKind[];
