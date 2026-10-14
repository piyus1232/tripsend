"use client";

import { AlertCircle, Check, Copy, Link2, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useGenerateInvite } from "@/components/invites/use-generate-invite";
import { formatDate } from "@/lib/format";

export function GenerateInviteBody({ tripId }: { tripId: string }) {
  const { state, copied, inviteUrl, handleGenerate, handleCopy } = useGenerateInvite(tripId);

  return (
    <div className="flex flex-col gap-4">
      {state.status !== "success" && (
        <Button onClick={handleGenerate} disabled={state.status === "loading"}>
          {state.status === "loading" ? <Loader2 className="animate-spin" /> : <Link2 />}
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
            Expires on {formatDate(state.result.invite.expiresAt)}
          </p>
        </div>
      )}
    </div>
  );
}
