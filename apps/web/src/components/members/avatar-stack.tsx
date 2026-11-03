import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarColorFor } from "@/lib/avatar-color";
import { initialsFor } from "@/lib/initials";
import { cn } from "@/lib/utils";

export type AvatarStackMember = {
  userId: string;
  name: string | null;
  email: string;
  avatarUrl?: string | null;
};

const SIZES = {
  sm: { avatar: "size-7", text: "text-[0.625rem]" },
  md: { avatar: "size-9", text: "text-xs" },
} as const;

/**
 * Overlapping member avatars with a `+N` overflow chip.
 * `ringClassName` matches the surface the stack sits on.
 */
export function AvatarStack({
  members,
  max = 4,
  size = "md",
  ringClassName = "ring-card",
  className,
}: {
  members: AvatarStackMember[];
  max?: number;
  size?: keyof typeof SIZES;
  ringClassName?: string;
  className?: string;
}) {
  const { avatar, text } = SIZES[size];
  const visible = members.slice(0, max);
  const overflow = members.length - visible.length;

  return (
    <div className={cn("flex -space-x-2", className)}>
      {visible.map((member) => (
        <Avatar
          key={member.userId}
          className={cn(avatar, "rounded-full ring-2", ringClassName)}
        >
          <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
          <AvatarFallback
            className={cn(
              "rounded-full font-semibold",
              text,
              avatarColorFor(member.userId),
            )}
          >
            {initialsFor(member.name, member.email)}
          </AvatarFallback>
        </Avatar>
      ))}
      {overflow > 0 ? (
        <span
          className={cn(
            "flex items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground ring-2",
            avatar,
            text,
            ringClassName,
          )}
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
