import {
  BedDouble,
  ChartColumn,
  Church,
  GraduationCap,
  type LucideIcon,
  Stamp,
  Stethoscope,
} from "lucide-react";
import type { ProductSlug } from "@/content/products";

export const productIcons: Record<ProductSlug, LucideIcon> = {
  school: GraduationCap,
  clinic: Stethoscope,
  finance: ChartColumn,
  loyalty: Stamp,
  church: Church,
  hotel: BedDouble,
};
