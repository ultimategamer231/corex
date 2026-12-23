import { ForgotPasswordForm } from "@corex/product/components/auth-pages";
import type { Metadata } from "next";
import { requestPasswordReset } from "../actions";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm action={requestPasswordReset} />;
}
