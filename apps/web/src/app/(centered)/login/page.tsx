"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { TripSendLogo } from "@/components/brand/trip-send-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth/auth-context";
import { consumePendingRedirect } from "@/lib/auth/redirect";

export default function LoginPage() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(consumePendingRedirect() ?? "/trips/new");
    }
  }, [status, router]);

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="flex flex-col items-center gap-6">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-11 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-8 text-center">
      <TripSendLogo />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Welcome to TripSend
        </h1>
        <p className="text-sm text-muted-foreground">
          Plan trips with friends, then keep every photo and memory together.
        </p>
      </div>
      <div className="w-full">
        <GoogleSignInButton />
      </div>
      <p className="text-xs text-muted-foreground">
        By continuing, you agree to our{" "}
        <a href="#" className="underline underline-offset-2 hover:text-foreground">
          Terms of Service
        </a>{" "}
        and{" "}
        <a href="#" className="underline underline-offset-2 hover:text-foreground">
          Privacy Policy
        </a>
        .
      </p>
    </div>
  );
}
