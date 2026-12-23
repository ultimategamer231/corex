import { NewPasswordForm } from "@corex/product/components/auth-pages";
import type { Metadata } from "next";
import { updatePassword } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return <NewPasswordForm action={updatePassword} />;
}
