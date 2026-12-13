import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SpinAmounts } from "./SpinAmounts";

describe("SpinAmounts", () => {
  it.each([
    [0n, "0", "-1"],
    [500000000000000000n, "0.5", "-0.5"],
    [1000000000000000000n, "1", "0"],
    [1500000000000000000n, "1.5", "+0.5"],
    [1n, "0.000000000000000001", "-0.999999999999999999"],
  ])("shows gross and net for payout %s", (payout, gross, net) => {
    render(<SpinAmounts amount={1000000000000000000n} payout={payout} />);
    expect(screen.getByText(`Gross payout: ${gross} ETH`)).toBeInTheDocument();
    expect(screen.getByText(`Net after stake: ${net} ETH`)).toBeInTheDocument();
  });
});
