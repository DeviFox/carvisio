import GarageLoader from "@/components/garage-loader";
import { Suspense } from "react";
import CarPageClient from "./car-page-client";

export default function Page() {
	return (
		<Suspense fallback={<GarageLoader />}>
			<CarPageClient />
		</Suspense>
	);
}