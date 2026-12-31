import type { Metadata } from "next";
import { SignInScreen } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Connexion", robots: { index: false } };

export default function Page() {
  return <SignInScreen />;
}
