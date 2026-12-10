import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { composeStories } from "@storybook/react-vite";
import * as betStories from "./BetControls.stories";
import * as balanceStories from "./BalancePanel.stories";
import * as roundStories from "./RoundStatus.stories";
import * as historyStories from "./SpinHistory.stories";
import * as verifyStories from "./VerifyDialog.stories";
import * as ledgerStories from "./LedgerFeed.stories";
import * as casinoStories from "./CasinoPanel.stories";
import * as paytableStories from "./Paytable.stories";
import * as howStories from "./HowItWorks.stories";

const all = {
  BetControls: composeStories(betStories),
  BalancePanel: composeStories(balanceStories),
  RoundStatus: composeStories(roundStories),
  SpinHistory: composeStories(historyStories),
  VerifyDialog: composeStories(verifyStories),
  LedgerFeed: composeStories(ledgerStories),
  CasinoPanel: composeStories(casinoStories),
  Paytable: composeStories(paytableStories),
  HowItWorks: composeStories(howStories),
};

describe("every story renders", () => {
  for (const [group, stories] of Object.entries(all)) {
    for (const [name, Story] of Object.entries(stories)) {
      it(`${group}/${name}`, () => {
        const { container } = render(<Story />);
        expect(container.textContent?.length ?? 0).toBeGreaterThan(0);
      });
    }
  }
});

describe("BetControls", () => {
  const { Ready, Interactive, LowBalance } = all.BetControls;

  it("calls onSpin", async () => {
    render(<Ready />);
    await userEvent.click(screen.getByRole("button", { name: /^spin$/i }));
    expect(Ready.args.onSpin).toHaveBeenCalled();
  });

  it("doubles and halves the bet inside the limits", async () => {
    render(<Interactive />);
    const amount = screen.getByTestId("bet-amount");
    expect(amount).toHaveTextContent("0.01 ETH");
    await userEvent.click(screen.getByRole("button", { name: "Double bet" }));
    expect(amount).toHaveTextContent("0.02 ETH");
    for (let i = 0; i < 6; i++) await userEvent.click(screen.getByRole("button", { name: "Double bet" }));
    expect(amount).toHaveTextContent("0.1 ETH");
    await userEvent.click(screen.getByRole("button", { name: "Halve bet" }));
    expect(amount).toHaveTextContent("0.05 ETH");
  });

  it("blocks the spin when the balance is too low", () => {
    render(<LowBalance />);
    expect(screen.getByRole("button", { name: /^spin$/i })).toBeDisabled();
    expect(screen.getByText("Balance too low")).toBeInTheDocument();
  });
});

describe("BalancePanel", () => {
  const { Default, Empty } = all.BalancePanel;

  it("deposits the typed amount", async () => {
    render(<Default />);
    const input = screen.getByLabelText("Deposit amount");
    await userEvent.clear(input);
    await userEvent.type(input, "1.5");
    await userEvent.click(screen.getByRole("button", { name: /deposit/i }));
    expect(Default.args.onDeposit).toHaveBeenCalledWith(1_500_000_000_000_000_000n);
  });

  it("does not deposit more than the wallet has", async () => {
    render(<Default />);
    const input = screen.getByLabelText("Deposit amount");
    await userEvent.clear(input);
    await userEvent.type(input, "50");
    expect(screen.getByRole("button", { name: /deposit/i })).toBeDisabled();
  });

  it("cannot cash out an empty balance", () => {
    render(<Empty />);
    expect(screen.getByRole("button", { name: /cash out/i })).toBeDisabled();
  });
});

describe("VerifyDialog", () => {
  it("confirms a true record", async () => {
    const { Win } = all.VerifyDialog;
    render(<Win />);
    await userEvent.click(screen.getByRole("button", { name: /verify/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/is equal to the result/)).toBeInTheDocument();
  });

  it("finds a changed record", async () => {
    const { Tampered } = all.VerifyDialog;
    render(<Tampered />);
    await userEvent.click(screen.getByRole("button", { name: /verify/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/is not equal/)).toBeInTheDocument();
  });
});

describe("RoundStatus", () => {
  it("shows the countdown to the drand round", () => {
    const { WaitingForRound } = all.RoundStatus;
    render(<WaitingForRound />);
    expect(screen.getByText(/Waiting for round 103599125/)).toBeInTheDocument();
  });
});

describe("CasinoPanel", () => {
  it("blocks the withdraw for a player who is not the owner", () => {
    const { NotOwner } = all.CasinoPanel;
    render(<NotOwner />);
    expect(screen.getByRole("button", { name: /withdraw/i })).toBeDisabled();
  });
});
