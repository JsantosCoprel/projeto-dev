import { ExternalLink, PlayCircle, VideoOff } from "lucide-react";
import { videoEmbed } from "@/services/conteudoService";
import { cn } from "@/lib/utils";

export function VideoPlayer({ url, className }: { url: string | null | undefined; className?: string }) {
  const embed = videoEmbed(url);
  if (!embed) {
    return (
      <div className={cn("flex aspect-video flex-col items-center justify-center gap-2 rounded-xl border border-gray-800 bg-gray-900/40 text-muted-foreground", className)}>
        <VideoOff className="h-8 w-8" />
        <p className="text-sm">Sem vídeo. Edite o conteúdo para colar o link da gravação.</p>
      </div>
    );
  }
  if (embed.kind === "iframe")
    return (
      <div className={cn("aspect-video overflow-hidden rounded-xl bg-black", className)}>
        <iframe
          src={embed.src}
          title="Vídeo"
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  if (embed.kind === "video")
    return <video src={embed.src} controls className={cn("aspect-video w-full rounded-xl bg-black", className)} />;
  return (
    <a
      href={embed.src}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "group flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border border-gray-800 bg-gradient-to-b from-gray-900 to-black text-white",
        className,
      )}
    >
      <PlayCircle className="h-14 w-14 text-white transition-transform group-hover:scale-110" />
      <p className="flex items-center gap-1.5 text-sm font-medium">
        Assistir em {embed.provedor} <ExternalLink className="h-4 w-4" />
      </p>
      <p className="max-w-md px-6 text-center text-xs text-gray-400">
        Gravações do Teams/Stream abrem com sua conta Microsoft. Para tocar aqui dentro, use o link de “Incorporar”.
      </p>
    </a>
  );
}
