import type { Metadata } from "next";
import { ForgotPasswordScreen } from "@/components/account/auth-forms";

export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false } };

export default function Page() {
  return <ForgotPasswordScreen />;
}
