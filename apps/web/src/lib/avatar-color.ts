/**
 * The five avatar colour pairs from the TripSend design system, assigned
 * deterministically per user so the same person keeps the same colour
 * everywhere they appear. Written as whole class strings (rather than built at
 * runtime) so Tailwind can see them.
 */
const AVATAR_PALETTES = [
  "bg-[#CCEBE5] text-[#0B5A53] dark:bg-[#0B5A53] dark:text-[#CCEBE5]",
  "bg-[#E0E7FF] text-[#3730A3] dark:bg-[#3730A3] dark:text-[#E0E7FF]",
  "bg-[#FCE7F3] text-[#9D174D] dark:bg-[#9D174D] dark:text-[#FCE7F3]",
  "bg-[#E0F2FE] text-[#075985] dark:bg-[#075985] dark:text-[#E0F2FE]",
  "bg-[#FEF3E8] text-[#B54708] dark:bg-[#B54708] dark:text-[#FEF3E8]",
] as const;

export function avatarColorFor(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  const index = Math.abs(hash) % AVATAR_PALETTES.length;
  return AVATAR_PALETTES[index] ?? AVATAR_PALETTES[0];
}
