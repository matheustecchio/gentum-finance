import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { useUpdates } from "./Updates";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => true }));

function Settings() {
  return useUpdates().panel;
}

it("keeps development and unconfigured builds off the channel", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValue(false);
  render(<Settings />);
  expect(screen.getByText(/unavailable/)).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("defers, retries after verification failure and handles current versions", async () => {
  const update = ["2.0.0", "Release notes"];
  vi.mocked(invoke).mockReset().mockResolvedValueOnce(true)
    .mockResolvedValueOnce(update).mockResolvedValueOnce(update)
    .mockRejectedValueOnce(new Error("Invalid signature"))
    .mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(null);
  render(<Settings />);
  await screen.findByText("Release notes");
  fireEvent.click(screen.getByText("Later"));
  expect(invoke).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Check for updates"));
  fireEvent.click(await screen.findByText("Download, install and restart"));
  await screen.findByText(/Update failed/);
  expect(invoke).toHaveBeenCalledWith("install_update", { version: "2.0.0" });
  fireEvent.click(screen.getByText("Check for updates"));
  await screen.findByText(/Could not check/);
  fireEvent.click(screen.getByText("Check for updates"));
  await screen.findByText(/up to date/);
});
