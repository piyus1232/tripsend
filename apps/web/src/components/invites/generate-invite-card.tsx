"use client";

import { AlertCircle, Check, Copy, Link2, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { generateInvite, type GenerateInviteResult } from "@/lib/api/trips";

function formatExpiry(expiresAt: string): string {
  const date = new Date(expiresAt);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function GenerateInviteCard({ tripId, tripName }: { tripId: string; tripName?: string }) {
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "success"; result: GenerateInviteResult }
  >({ status: "idle" });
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
      ? `${window.location.origin}/invite/${state.result.token}`
      : null;

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Invite friends{tripName ? ` to ${tripName}` : ""}</CardTitle>
        <CardDescription>Anyone with this link can join the trip.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.status !== "success" && (
          <Button onClick={handleGenerate} disabled={state.status === "loading"}>
            {state.status === "loading" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Link2 />
            )}
            Generate invite link
          </Button>
        )}

        {state.status === "error" && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        )}

        {state.status === "success" && inviteUrl && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="invite-url">Invite link</Label>
            <div className="flex gap-2">
              <Input id="invite-url" readOnly value={inviteUrl} onFocus={(e) => e.target.select()} />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copy invite link"
                onClick={() => handleCopy(inviteUrl)}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Expires on {formatExpiry(state.result.invite.expiresAt)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
