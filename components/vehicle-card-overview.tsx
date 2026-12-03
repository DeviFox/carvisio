import Image from "next/image";
import type { ReactNode } from "react";
import styles from "@/app/page.module.css";
import { VEHICLE_IMAGES } from "@/lib/iso/vehicle-images";
import type { BodyType } from "@/lib/types";

export default function VehicleCardOverview({ bodyType, imageSrc, children }: {
  bodyType?: BodyType;
  imageSrc?: string;
  children: ReactNode;
}) {
  const image = imageSrc ?? VEHICLE_IMAGES[bodyType ?? "other"] ?? VEHICLE_IMAGES.other;

  return (
    <div className={styles.carCardOverview}>
      <div className={styles.carCardMain}>{children}</div>
      <Image className={styles.carCardIllustration} src={image} alt="" width={1536} height={1024} unoptimized />
    </div>
  );
}
