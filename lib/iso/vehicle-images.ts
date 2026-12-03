import type { BodyType } from "@/lib/types";

export const DELOREAN_IMAGE = "/images/delorean.webp";

export const VEHICLE_IMAGES: Record<BodyType, string> = {
  sedan: "/images/sedan.webp",
  hatchback: "/images/hatchback.webp",
  wagon: "/images/wagon.webp",
  coupe: "/images/coupe.webp",
  crossover: "/images/suv.webp",
  suv: "/images/offroad.webp",
  pickup: "/images/pickup.webp",
  minivan: "/images/minivan.webp",
  van: "/images/cargo.webp",
  other: "/images/other.webp",
};
