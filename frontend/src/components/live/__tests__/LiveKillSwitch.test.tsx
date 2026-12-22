import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LiveKillSwitch } from "../LiveKillSwitch";

const apiMock = vi.hoisted(() => ({
  haltLive: vi.fn(),
  resumeLive: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

it("halts every broker after confirmation and clears the halt again", async () => {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  apiMock.haltLive.mockResolvedValue({ halted: true, reason: "user requested halt", sentinel: "/halt" });

  const { rerender } = render(
    <LiveKillSwitch status={{ global_halted: false, brokers: [] }} onChanged={onChanged} />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Halt all live trading" }));
  const haltDialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(haltDialog).getByRole("button", { name: "Halt now" }));

  await waitFor(() => expect(apiMock.haltLive).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));

  apiMock.resumeLive.mockResolvedValue({ halted: false, reason: "resumed", sentinel: "/halt" });
  rerender(<LiveKillSwitch status={{ global_halted: true, brokers: [] }} onChanged={onChanged} />);

  fireEvent.click(screen.getByRole("button", { name: "Clear the halt" }));
  const resumeDialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(resumeDialog).getByRole("button", { name: "Resume trading" }));

  await waitFor(() => expect(apiMock.resumeLive).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
});
