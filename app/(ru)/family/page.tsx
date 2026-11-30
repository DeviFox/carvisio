import type { Metadata } from "next";
import FamilyInvitePage from "@/components/family-invite-page";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function Page() {
  return <FamilyInvitePage />;
}
