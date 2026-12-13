import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = [
  {
    who: "Casino",
    title: "Fund the bankroll",
    text: "The owner sends ETH to the contract with fundHouse. This money pays the wins.",
  },
  {
    who: "Player",
    title: "Deposit",
    text: "A player can deposit first. On Ethereum, the wallet can also pay the full stake when the casino balance is too low.",
  },
  {
    who: "Contract",
    title: "Spin and lock",
    text: "The bet leaves the player balance. The contract locks bankroll for the top win (65.5x), so it can always pay.",
  },
  {
    who: "Beacon",
    title: "Future draw",
    text: "The contract picks a round two steps ahead. The demo simulates that draw locally.",
  },
  {
    who: "Relayer",
    title: "Publish and settle",
    text: "A relayer puts the round on the beacon contract and calls settle. Anybody can call settle.",
  },
  {
    who: "Contract",
    title: "Pay",
    text: "The payout goes to the player balance. The rest of the bet and the lock go back to the bankroll.",
  },
  {
    who: "Player",
    title: "Cash out",
    text: "The player calls cashout. The contract sends the whole balance back to the wallet.",
  },
];

/** A short explanation of the money flow, in the app. */
export function HowItWorks() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>How the money moves</CardTitle>
        <CardDescription>The offline demo simulates these steps with test funds and a local draw.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3 md:grid-cols-4 xl:grid-cols-7">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-lg border bg-background/30 p-3 text-sm">
              <div className="text-[10px] tracking-widest text-primary uppercase">
                {i + 1}. {s.who}
              </div>
              <div className="font-display">{s.title}</div>
              <p className="mt-1 text-xs text-muted-foreground">{s.text}</p>
              {i < STEPS.length - 1 && (
                <ArrowRight className="absolute top-1/2 -right-3 hidden size-4 -translate-y-1/2 text-primary xl:block" />
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
