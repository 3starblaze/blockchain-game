import { Plug, Satellite } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BackendKind } from "@/backend";
import { shortAddress } from "@/lib/format";

export interface ModeSwitcherProps {
  mode: BackendKind;
  ethereumAvailable: boolean;
  connected: boolean;
  address?: string;
  fastRounds?: boolean;
  onModeChange: (mode: BackendKind) => void;
  onConnect: () => void;
  onFastRoundsChange?: (fast: boolean) => void;
}

/** Switch between the offline demo and a real chain with MetaMask. */
export function ModeSwitcher({
  mode,
  ethereumAvailable,
  connected,
  address,
  fastRounds,
  onModeChange,
  onConnect,
  onFastRoundsChange,
}: ModeSwitcherProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {ethereumAvailable ? (
        <Tabs value={mode} onValueChange={(v) => onModeChange(v as BackendKind)}>
          <TabsList>
            <TabsTrigger value="simulated">
              <Satellite /> Offline demo
            </TabsTrigger>
            <TabsTrigger value="ethereum">
              <Plug /> Ethereum
            </TabsTrigger>
          </TabsList>
        </Tabs>
      ) : (
        <Badge variant="secondary" className="gap-1">
          <Satellite /> Offline demo, no blockchain
        </Badge>
      )}
      {mode === "simulated" && onFastRoundsChange && (
        <Label className="text-xs text-muted-foreground">
          <Switch checked={fastRounds} onCheckedChange={onFastRoundsChange} aria-label="Fast beacon rounds" />
          {fastRounds ? "1 s rounds" : "3 s rounds (drand speed)"}
        </Label>
      )}
      {mode === "ethereum" &&
        (connected ? (
          <Badge variant="outline" className="font-mono">
            {address ? shortAddress(address) : "connected"}
          </Badge>
        ) : (
          <Button size="sm" onClick={onConnect}>
            Connect MetaMask
          </Button>
        ))}
    </div>
  );
}
