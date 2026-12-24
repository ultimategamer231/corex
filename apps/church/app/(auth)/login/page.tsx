import { type LoginParams, SignInForm } from "@corex/product/components/auth-pages";
import type { Metadata } from "next";
import { demoInstance } from "@/lib/demo";
import { enterDemo, signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<LoginParams> }) {
  return (
    <SignInForm
      app="church"
      product="Corex Church"
      noAccess="This account does not have access to this church. Ask the head pastor."
      demo={demoInstance()}
      params={await searchParams}
      signIn={signIn}
      enterDemo={enterDemo}
    />
  );
}
