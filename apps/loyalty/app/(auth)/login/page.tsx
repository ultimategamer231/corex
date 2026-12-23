import { type LoginParams, SignInForm } from "@corex/product/components/auth-pages";
import type { Metadata } from "next";
import { demoInstance } from "@/lib/demo";
import { enterDemo, signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<LoginParams> }) {
  return (
    <SignInForm
      app="loyalty"
      product="Corex Loyalty"
      noAccess="This account does not have access to this business. Ask the owner."
      demo={demoInstance()}
      params={await searchParams}
      signIn={signIn}
      enterDemo={enterDemo}
    />
  );
}
