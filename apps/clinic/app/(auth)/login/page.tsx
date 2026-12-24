import { type LoginParams, SignInForm } from "@corex/product/components/auth-pages";
import type { Metadata } from "next";
import { demoInstance } from "@/lib/demo";
import { enterDemo, signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<LoginParams> }) {
  return (
    <SignInForm
      app="clinic"
      product="Hospital & Clinic Management"
      noAccess="This account does not have access to this organization. Ask your administrator."
      demo={demoInstance()}
      params={await searchParams}
      signIn={signIn}
      enterDemo={enterDemo}
    />
  );
}
