"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MemberPicker } from "@/components/expenses/member-picker";
import { ApiError } from "@/lib/api/client";
import { createExpenseGroup, type ExpenseGroup } from "@/lib/api/expense-group";
import type { TripMemberWithUser } from "@/lib/api/trips";
import { expenseGroupNameSchema } from "@/lib/validations/expense-group";

export function CreateGroupDialog({
  open,
  onOpenChange,
  tripId,
  members,
  currentUserId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  members: TripMemberWithUser[];
  currentUserId: string | undefined;
  onCreated: (group: ExpenseGroup) => void;
}) {
  const formId = useId();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) {
      setName("");
      setSelected(new Set());
      setError(null);
    }
    onOpenChange(next);
  }

  function toggle(userId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const validation = expenseGroupNameSchema.safeParse(name);
    if (!validation.success) {
      setError(validation.error.issues[0]?.message ?? "Invalid group name");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      // The server always adds the creator, so they're never in `selected`.
      const { group } = await createExpenseGroup(tripId, validation.data, [...selected]);
      onCreated(group);
      handleOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Couldn't create the group. Try again.",
      );
      setSubmitting(false);
    }
  }

  // You're always in a group you create, so you're shown locked rather than
  // as an unticked option you could mistakenly leave out.
  const selectable = members;
  const lockedIds = currentUserId ? [currentUserId] : [];
  const totalMembers = selected.size + lockedIds.length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New private group</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-name`}>Group name</Label>
            <Input
              id={`${formId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Roommates"
              maxLength={100}
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Members</Label>
            <p className="text-xs text-muted-foreground">
              Only these people can see this group&apos;s expenses and balances.
            </p>
            <MemberPicker
              members={selectable}
              selectedIds={selected}
              onToggle={toggle}
              lockedIds={lockedIds}
              lockedHint="You — always included"
            />
            <p className="text-xs text-muted-foreground">
              {totalMembers} {totalMembers === 1 ? "person" : "people"} will share these expenses
            </p>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !name.trim()}>
              {submitting && <Loader2 className="animate-spin" />}
              Create group
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
