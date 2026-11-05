"use client";

import { Archive, Loader2, Trash2, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { MemberPicker } from "@/components/expenses/member-picker";
import { ApiError } from "@/lib/api/client";
import {
  addExpenseGroupMembers,
  deleteExpenseGroup,
  getExpenseGroup,
  removeExpenseGroupMember,
  renameExpenseGroup,
  setExpenseGroupArchived,
  type ExpenseGroupMember,
} from "@/lib/api/expense-group";
import type { TripMemberWithUser } from "@/lib/api/trips";
import { expenseGroupNameSchema } from "@/lib/validations/expense-group";
import { avatarColorFor } from "@/lib/avatar-color";
import { initialsFor } from "@/lib/initials";
import { cn } from "@/lib/utils";

export function GroupSettingsDialog({
  open,
  onOpenChange,
  groupId,
  groupName,
  tripMembers,
  onChanged,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  groupName: string;
  tripMembers: TripMemberWithUser[];
  /** Renamed or membership changed — refresh the switcher. */
  onChanged: () => void;
  /** Archived or deleted — this group is gone from the switcher. */
  onRemoved: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(groupName);
  const [members, setMembers] = useState<ExpenseGroupMember[] | null>(null);
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The parent mounts this only while open, so initial state above is always
  // fresh — this effect just loads the member list.
  useEffect(() => {
    let active = true;
    getExpenseGroup(groupId)
      .then((detail) => {
        if (active) setMembers(detail.members);
      })
      .catch(() => {
        if (active) setError("Couldn't load this group's members.");
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  function describe(err: unknown, fallback: string): string {
    return err instanceof ApiError ? err.message : fallback;
  }

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(describe(err, "Something went wrong. Try again."));
    } finally {
      setBusy(null);
    }
  }

  const memberIds = new Set(members?.map((m) => m.userId) ?? []);
  const addable = tripMembers.filter((m) => !memberIds.has(m.userId));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Group settings</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-name`}>Name</Label>
            <div className="flex gap-2">
              <Input
                id={`${formId}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
              />
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null || !name.trim() || name.trim() === groupName}
                onClick={() => {
                  const validation = expenseGroupNameSchema.safeParse(name);
                  if (!validation.success) {
                    setError(validation.error.issues[0]?.message ?? "Invalid group name");
                    return;
                  }
                  run("rename", async () => {
                    await renameExpenseGroup(groupId, validation.data);
                    toast.success("Group renamed");
                    onChanged();
                  });
                }}
              >
                {busy === "rename" && <Loader2 className="animate-spin" />}
                Save
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Members</Label>
            {members === null ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : (
              <div className="flex flex-col divide-y divide-border rounded-xl border border-border">
                {members.map((member) => (
                  <div key={member.userId} className="flex items-center gap-3 px-3 py-2">
                    <Avatar className="size-7">
                      <AvatarFallback
                        className={cn("text-[0.625rem] font-semibold", avatarColorFor(member.userId))}
                      >
                        {initialsFor(member.name, member.email)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {member.name ?? member.email}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${member.name ?? member.email}`}
                      disabled={busy !== null || members.length === 1}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        run(`remove-${member.userId}`, async () => {
                          await removeExpenseGroupMember(groupId, member.userId);
                          setMembers((prev) =>
                            (prev ?? []).filter((m) => m.userId !== member.userId),
                          );
                          onChanged();
                        })
                      }
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Removing someone keeps their past shares and balances — they just stop sharing new
              expenses.
            </p>
          </div>

          {addable.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>Add from the trip</Label>
              <MemberPicker
                members={addable}
                selectedIds={adding}
                onToggle={(userId) =>
                  setAdding((prev) => {
                    const next = new Set(prev);
                    if (next.has(userId)) next.delete(userId);
                    else next.add(userId);
                    return next;
                  })
                }
              />
              <Button
                type="button"
                variant="outline"
                className="self-start"
                disabled={busy !== null || adding.size === 0}
                onClick={() =>
                  run("add", async () => {
                    const result = await addExpenseGroupMembers(groupId, [...adding]);
                    setMembers(result.members);
                    setAdding(new Set());
                    toast.success("Members added");
                    onChanged();
                  })
                }
              >
                {busy === "add" && <Loader2 className="animate-spin" />}
                Add {adding.size > 0 ? adding.size : ""}
              </Button>
            </div>
          )}

          <Separator />

          <div className="flex flex-col gap-2">
            <Label>Danger zone</Label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  run("archive", async () => {
                    await setExpenseGroupArchived(groupId, true);
                    toast.success("Group archived");
                    onRemoved();
                  })
                }
              >
                {busy === "archive" ? <Loader2 className="animate-spin" /> : <Archive />}
                Archive
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy !== null}
                onClick={() =>
                  run("delete", async () => {
                    await deleteExpenseGroup(groupId);
                    toast.success("Group deleted");
                    onRemoved();
                  })
                }
              >
                {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Delete
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              A group that already has expenses can only be archived — deleting would destroy its
              financial history.
            </p>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
