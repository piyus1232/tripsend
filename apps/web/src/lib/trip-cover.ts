import type { Trip } from "@/lib/api/trips";

export const COVER_GRADIENTS: Record<Trip["coverGradient"], { label: string; className: string }> = {
  teal: { label: "Teal", className: "bg-[linear-gradient(135deg,#0F766E,#115E59)]" },
  ocean: { label: "Ocean", className: "bg-[linear-gradient(135deg,#075985,#164E63)]" },
  sunset: { label: "Sunset", className: "bg-[linear-gradient(135deg,#9A3412,#9D174D)]" },
  slate: { label: "Slate", className: "bg-[linear-gradient(135deg,#334155,#0F172A)]" },
};
