import type { Metadata } from "next";
import { SignUpScreen } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Créer un compte", robots: { index: false } };

export default function Page() {
  return <SignUpScreen />;
}
