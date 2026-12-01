// What the player needs from the YouTube engine, on iPhone and in the web preview alike.
export type YouTubeEvents = {
  onState: (state: { playing: boolean; buffering: boolean }) => void;
  onTime: (position: number, duration: number) => void;
  onEnded: () => void;
  onError: () => void;
};

export type YouTubeHandle = {
  load: (videoId: string, autoplay: boolean) => void;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  stop: () => void;
};
