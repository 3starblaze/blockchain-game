import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VerifyDialog } from "./VerifyDialog";
import { WIN_RECORD } from "./fixtures";

describe("local result verification", () => {
  it.each([
    { ...WIN_RECORD, seed: `0x${"0".repeat(64)}` as const },
    { ...WIN_RECORD, stops: [0, 0, 0] as typeof WIN_RECORD.stops },
    { ...WIN_RECORD, totalMultiplier: WIN_RECORD.totalMultiplier + 1 },
    { ...WIN_RECORD, payout: WIN_RECORD.payout + 1n },
  ])("rejects a changed checked value", async (record) => {
    render(<VerifyDialog record={record} />);
    await userEvent.click(screen.getByRole("button", { name: /verify/i }));
    expect(screen.getByText(/do not match the local record/)).toBeInTheDocument();
  });
});
