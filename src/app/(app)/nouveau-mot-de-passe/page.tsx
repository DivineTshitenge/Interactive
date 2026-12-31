import type { Metadata } from "next";
import { NewPasswordScreen } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false } };

export default function Page() {
  return <NewPasswordScreen />;
}
