"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/client";
import { generateInvite, type GenerateInviteResult } from "@/lib/api/trips";

type GenerateInviteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; result: GenerateInviteResult };

export function useGenerateInvite(tripId: string) {
  const [state, setState] = useState<GenerateInviteState>({ status: "idle" });
  const [copied, setCopied] = useState(false);

  async function handleGenerate() {
    setState({ status: "loading" });
    try {
      const result = await generateInvite(tripId);
      setState({ status: "success", result });
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Couldn't generate an invite link. Try again.";
      setState({ status: "error", message });
    }
  }

  async function handleCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Invite link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy the link — copy it manually instead");
    }
  }

  const inviteUrl =
    state.status === "success"
      ? `${window.location.origin}/join?token=${state.result.token}`
      : null;

  return { state, copied, inviteUrl, handleGenerate, handleCopy };
}
