"use client";

import { Archive, CheckCircle2, ImageIcon, Loader2, LogOut, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { deleteTrip, leaveTrip, renameTrip, updateTripDetails, type Trip } from "@/lib/api/trips";
import { renameTripSchema } from "@/lib/validations/trip";

export function TripActionsMenu({
  tripId,
  tripName,
  isTripOwner,
  onRenamed,
  onChangeCover,
  onStatusChanged,
  status,
}: {
  tripId: string;
  tripName: string;
  isTripOwner: boolean;
  onRenamed: (name: string) => void;
  onChangeCover: () => void;
  onStatusChanged: (status: Trip["status"]) => void;
  status: Trip["status"];
}) {
  const router = useRouter();
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameInput, setNameInput] = useState(tripName);
  const [renaming, setRenaming] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function handleRename(event: React.FormEvent) {
    event.preventDefault();
    const validation = renameTripSchema.safeParse(nameInput);
    if (!validation.success) {
      toast.error(validation.error.issues[0]?.message ?? "Invalid trip name");
      return;
    }

    setRenaming(true);
    try {
      const updated = await renameTrip(tripId, validation.data);
      onRenamed(updated.name);
      setRenameOpen(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't rename trip";
      toast.error(message);
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteTrip(tripId);
      router.push("/trips");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete trip";
      toast.error(message);
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  async function handleLeave() {
    setLeaving(true);
    try {
      await leaveTrip(tripId);
      router.push("/trips");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't leave trip";
      toast.error(message);
      setLeaving(false);
      setLeaveOpen(false);
    }
  }

  async function changeStatus(next: Trip["status"]) {
    try {
      const updated = await updateTripDetails(tripId, { status: next });
      onStatusChanged(updated.status);
      toast.success(next === "active" ? "Trip reopened" : next === "completed" ? "Trip completed" : "Trip archived");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't update trip status");
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button type="button" variant="outline" size="icon" aria-label="Trip actions" title="Trip actions">
              <MoreHorizontal />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {isTripOwner ? (
            <>
              <DropdownMenuItem onClick={onChangeCover}>
                <ImageIcon />
                Change cover
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setNameInput(tripName);
                  setRenameOpen(true);
                }}
              >
                <Pencil />
                Rename trip
              </DropdownMenuItem>
              {status === "active" ? (
                <>
                  <DropdownMenuItem onClick={() => void changeStatus("completed")}><CheckCircle2 />Complete trip</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void changeStatus("archived")}><Archive />Archive trip</DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onClick={() => void changeStatus("active")}><RotateCcw />Reopen trip</DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
                <Trash2 />
                Delete trip
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem variant="destructive" onClick={() => setLeaveOpen(true)}>
              <LogOut />
              Leave trip
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <form onSubmit={handleRename} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Rename trip</DialogTitle>
            </DialogHeader>
            <Input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={100}
              autoFocus
              disabled={renaming}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameOpen(false)}
                disabled={renaming}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={renaming || !nameInput.trim()}>
                {renaming && <Loader2 className="animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this trip?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes &quot;{tripName}&quot; along with all its photos, videos, and
              invites for every member. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={handleDelete}
            >
              {deleting && <Loader2 className="animate-spin" />}
              Delete trip
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this trip?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ll lose access to &quot;{tripName}&quot; and its photos. You can rejoin later
              with a new invite link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={leaving} onClick={handleLeave}>
              {leaving && <Loader2 className="animate-spin" />}
              Leave trip
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
