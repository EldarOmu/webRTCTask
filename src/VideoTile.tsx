import { useEffect, useRef } from "react";

interface VideoTileProps {
  stream: MediaStream | null;
  className: string;
  muted?: boolean;
  label: string;
}

// React не умеет передавать srcObject через props, поэтому ставим его вручную.
function VideoTile({ stream, className, muted = false, label }: VideoTileProps) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) {
      return;
    }
    element.srcObject = stream;
    element.muted = muted;
    if (stream) {
      element.play().catch(() => undefined);
    }
  }, [stream, muted]);

  return <video ref={video} className={className} aria-label={label} autoPlay playsInline muted={muted} />;
}

export default VideoTile;
