import { HardDrive, Heart, ImageIcon, Video } from "lucide-react";
import { StatCard } from "@/components/shell/stat-card";
import type { TripMedia } from "@/lib/api/media";
import { formatBytes } from "@/lib/format";

export function TripMediaStats({ media }: { media: TripMedia[] }) {
  const photoCount = media.filter((item) => item.mimeType.startsWith("image/")).length;
  const videoCount = media.filter((item) => item.mimeType.startsWith("video/")).length;
  const favoriteCount = media.filter((item) => item.isFavorited).length;
  const totalBytes = media.reduce((sum, item) => sum + item.sizeBytes, 0);

  const stats = [
    {
      icon: ImageIcon,
      tone: "teal",
      value: photoCount,
      label: photoCount === 1 ? "Photo" : "Photos",
    },
    {
      icon: Video,
      tone: "indigo",
      value: videoCount,
      label: videoCount === 1 ? "Video" : "Videos",
    },
    { icon: Heart, tone: "pink", value: favoriteCount, label: "Favorites" },
    { icon: HardDrive, tone: "amber", value: formatBytes(totalBytes), label: "Storage used" },
  ] as const;

  return (
    <div className="flex flex-wrap gap-4">
      {stats.map(({ icon, tone, value, label }) => (
        <StatCard key={label} icon={icon} tone={tone} value={value} label={label} />
      ))}
    </div>
  );
}
