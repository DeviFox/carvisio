import type { Metadata } from "next";
import { Suspense } from "react";
import GarageLoader from "@/components/garage-loader";
import { DemoCarClient } from "../car/car-page-client";

export const metadata: Metadata = {
  title: "Демонстрационный автомобиль · DeLorean DMC-12",
  description: "Попробуйте журнал обслуживания Carvisio на примере DeLorean DMC-12.",
};

export default function Page() {
  return (
    <Suspense fallback={<GarageLoader />}>
      <DemoCarClient />
    </Suspense>
  );
}
