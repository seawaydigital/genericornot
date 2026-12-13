import { authOptions } from "@/lib/auth";
import { safeCallbackUrl } from "@/lib/safe-callback";
import { SignInForm } from "./signin-form";

interface PageProps {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}

export default async function SignInPage({ searchParams }: PageProps) {
  const { callbackUrl } = await searchParams;
  const availableProviders = (authOptions.providers ?? []).map((p) => p.id);
  return (
    <SignInForm availableProviders={availableProviders} callbackUrl={safeCallbackUrl(callbackUrl)} />
  );
}
