import { BedDouble, Car, Coffee, Scissors, ShoppingBag, Utensils } from "lucide-react";
import type * as React from "react";
import type { BusinessKind } from "@/lib/business";

/** On the stamps and in Settings. Not a client module, so server pages can read it too. */
export const BUSINESS_ICON: Record<BusinessKind, React.ReactElement> = {
  restaurant: <Utensils />,
  cafe: <Coffee />,
  salon: <Scissors />,
  shop: <ShoppingBag />,
  hotel: <BedDouble />,
  garage: <Car />,
};
