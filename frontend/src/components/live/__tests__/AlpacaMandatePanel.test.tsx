import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AlpacaMandatePanel } from "../AlpacaMandatePanel";
import type { LiveStatus } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  getLiveAccounts: vi.fn(),
  proposeMandate: vi.fn(),
  commitMandate: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

const connected: LiveStatus = {
  global_halted: false,
  brokers: [
    {
      auth: {
        broker: "alpaca",
        oauth_token_present: false,
        is_live_broker: true,
        transport: "broker_sdk",
        connection_state: "connected",
        configured: true,
      },
      runner: { broker: "alpaca", alive: false, last_tick: null, last_tick_age_seconds: null },
      mandate: null,
      halted: false,
    },
  ],
};

const proposal = {
  type: "mandate.proposal",
  proposal_id: `mp_${"a".repeat(32)}`,
  profiles: [
    {
      ordinal: 1,
      label: "conservative",
      universe: ["AAPL"],
      asset_classes: ["us_equity"],
      max_order_usd: 250,
      account_funding_usd: 10_000,
      max_total_exposure_usd: 10_000,
      daily_trade_cap: 2,
      leverage: "none",
      instruments: ["equity"],
    },
  ],
};

it("drafts clamped options and commits only after the consent box is ticked", async () => {
  apiMock.getLiveAccounts.mockResolvedValue({
    status: "ok",
    broker: "alpaca",
    account_selection_required: true,
    accounts: [
      { account_ref: "acct_1", label: "Main", is_default: true, agentic_allowed: true, deactivated: false },
    ],
  });
  apiMock.proposeMandate.mockResolvedValue(proposal);
  apiMock.commitMandate.mockResolvedValue({ mandate_id: "m1", consent_record_id: "c1" });
  const onChanged = vi.fn().mockResolvedValue(undefined);

  render(<AlpacaMandatePanel status={connected} onChanged={onChanged} />);

  await waitFor(() => expect(apiMock.getLiveAccounts).toHaveBeenCalledWith("alpaca"));
  fireEvent.change(screen.getByLabelText("Account funding (USD)"), { target: { value: "10000" } });
  fireEvent.click(screen.getByRole("button", { name: "Draft mandate options" }));

  await waitFor(() =>
    expect(apiMock.proposeMandate).toHaveBeenCalledWith(
      expect.objectContaining({ broker: "alpaca", account_funding_usd: 10000, universe: ["AAPL", "MSFT", "NVDA", "GOOGL"] }),
    ),
  );

  fireEvent.click(await screen.findByRole("button", { name: "Commit mandate" }));
  const dialog = await screen.findByRole("alertdialog");
  const confirm = within(dialog).getByRole("button", { name: "Commit mandate" });
  expect(confirm).toBeDisabled();

  fireEvent.click(within(dialog).getByRole("checkbox"));
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);

  await waitFor(() =>
    expect(apiMock.commitMandate).toHaveBeenCalledWith({
      broker: "alpaca",
      proposal_id: proposal.proposal_id,
      selected_ordinal: 1,
      consent_ack: true,
      account_ref: "acct_1",
    }),
  );
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
});

it("keeps the interface inert until Alpaca is connected", async () => {
  const notConnected: LiveStatus = {
    global_halted: false,
    brokers: [
      {
        auth: { broker: "alpaca", oauth_token_present: false, is_live_broker: false, connection_state: "ready" },
        runner: { broker: "alpaca", alive: false, last_tick: null, last_tick_age_seconds: null },
        mandate: null,
        halted: false,
      },
    ],
  };

  render(<AlpacaMandatePanel status={notConnected} onChanged={vi.fn()} />);

  expect(screen.getByText("Connect Alpaca first")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Draft mandate options" })).not.toBeInTheDocument();
  expect(apiMock.getLiveAccounts).not.toHaveBeenCalled();
});
