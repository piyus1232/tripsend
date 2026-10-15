import { HardDrive, Heart, ImageIcon, Video } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { TripMedia } from "@/lib/api/media";
import { formatBytes } from "@/lib/format";

export function TripMediaStats({ media }: { media: TripMedia[] }) {
  const photoCount = media.filter((item) => item.mimeType.startsWith("image/")).length;
  const videoCount = media.filter((item) => item.mimeType.startsWith("video/")).length;
  const favoriteCount = media.filter((item) => item.isFavorited).length;
  const totalBytes = media.reduce((sum, item) => sum + item.sizeBytes, 0);

  const stats = [
    { icon: ImageIcon, value: photoCount, label: photoCount === 1 ? "Photo" : "Photos" },
    { icon: Video, value: videoCount, label: videoCount === 1 ? "Video" : "Videos" },
    { icon: Heart, value: favoriteCount, label: "Favorites" },
    { icon: HardDrive, value: formatBytes(totalBytes), label: "Total size" },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {stats.map(({ icon: Icon, value, label }) => (
        <Card key={label} className="gap-1 py-3">
          <CardContent className="flex flex-col gap-1 px-3">
            <Icon className="size-4 text-muted-foreground" />
            <span className="text-xl font-semibold text-foreground">{value}</span>
            <span className="text-xs text-muted-foreground">{label}</span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
