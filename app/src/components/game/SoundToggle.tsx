import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sfx } from "@/audio/sfx";

export function SoundToggle() {
  const [muted, setMuted] = useState(sfx.muted);
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={muted ? "Turn sound on" : "Turn sound off"}
      onClick={() => {
        sfx.unlock();
        sfx.setMuted(!muted);
        setMuted(!muted);
        if (muted) sfx.click();
      }}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </Button>
  );
}
