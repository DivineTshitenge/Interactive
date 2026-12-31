import type { Metadata } from "next";
import { CallbackScreen } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Confirmation", robots: { index: false } };

export default function Page() {
  return <CallbackScreen />;
}
