import type { Metadata } from "next";
import GuestVehicles from "./guest-vehicles";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function Page() {
  return <GuestVehicles />;
}
