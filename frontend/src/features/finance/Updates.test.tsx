import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { useUpdates } from "./Updates";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => true }));

function Settings() {
  return useUpdates().panel;
}

function Workspace() {
  const { notification, panel } = useUpdates();
  return <><button>Workspace action</button>{notification}{panel}</>;
}

it("keeps development and unconfigured builds off the channel", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValue(false);
  render(<Settings />);
  expect(screen.getByText(/unavailable/)).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("defers, retries after verification failure and handles current versions", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValueOnce(true)
    .mockResolvedValueOnce("2.0.0").mockResolvedValueOnce("2.0.0")
    .mockRejectedValueOnce(new Error("Invalid signature"))
    .mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(null);
  render(<Settings />);
  await screen.findByText("Release notes");
  fireEvent.click(screen.getByText("Later"));
  expect(invoke).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Check for updates"));
  fireEvent.click(await screen.findByRole("button", { name: "Update" }));
  await screen.findByText(/Update failed/);
  expect(invoke).toHaveBeenCalledWith("install_update", { version: "2.0.0" });
  fireEvent.click(screen.getByText("Check for updates"));
  await screen.findByText(/Could not check/);
  fireEvent.click(screen.getByText("Check for updates"));
  await screen.findByText(/up to date/);
});

it("offers the update without stealing focus and opens the exact GitHub release", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValueOnce(true)
    .mockResolvedValueOnce("2.0.0").mockResolvedValueOnce(undefined);
  render(<Workspace />);
  const workspaceAction = screen.getByRole("button", { name: "Workspace action" });
  workspaceAction.focus();
  const notice = await screen.findByRole("region", { name: "Software update" });
  expect(workspaceAction).toHaveFocus();
  expect(within(notice).getByText("Gentum Finance v2.0.0 is ready.")).toBeVisible();
  const notes = within(notice).getByRole("link", { name: "Release notes" });
  expect(notes).toHaveAttribute("href", "https://github.com/matheustecchio/gentum-finance/releases/tag/v2.0.0");
  expect(fireEvent.click(notes)).toBe(false);
  expect(invoke).toHaveBeenLastCalledWith("open_release_notes", { version: "2.0.0" });
  expect(invoke).not.toHaveBeenCalledWith("install_update", expect.anything());
});

it("dismisses the notification and shows it again after a manual check", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValueOnce(true)
    .mockResolvedValueOnce("2.0.0").mockResolvedValueOnce("2.0.0");
  render(<Workspace />);
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss update notification" }));
  expect(screen.queryByRole("region", { name: "Software update" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
  expect(await screen.findByRole("region", { name: "Software update" })).toBeVisible();
});

it("keeps an offer available if the system browser cannot open", async () => {
  vi.mocked(invoke).mockReset().mockResolvedValueOnce(true)
    .mockResolvedValueOnce("2.0.0").mockRejectedValueOnce(new Error("No browser"));
  render(<Settings />);
  fireEvent.click(await screen.findByRole("link", { name: "Release notes" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not open your browser.");
  expect(screen.getByRole("button", { name: "Update" })).toBeEnabled();
});
