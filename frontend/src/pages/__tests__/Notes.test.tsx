import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Notes } from "../Notes";

const apiMock = vi.hoisted(() => ({
  listNotes: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

const note = {
  id: "note_1",
  title: "Desk rules",
  body: "no chasing",
  created_at: "2026-12-01T00:00:00+00:00",
  updated_at: "2026-12-01T00:00:00+00:00",
};

it("loads a note, saves an edit and deletes it", async () => {
  apiMock.listNotes.mockResolvedValue({ status: "ok", notes: [note] });
  apiMock.updateNote.mockResolvedValue({
    status: "ok",
    note: { ...note, body: "no chasing, ever" },
  });
  apiMock.deleteNote.mockResolvedValue({ status: "ok", deleted: note.id });

  render(<Notes />);

  const body = await screen.findByPlaceholderText(/Write anything/);
  await waitFor(() => expect(screen.getByDisplayValue("Desk rules")).toBeInTheDocument());

  fireEvent.change(body, { target: { value: "no chasing, ever" } });
  fireEvent.click(screen.getByRole("button", { name: "Save note" }));

  await waitFor(() =>
    expect(apiMock.updateNote).toHaveBeenCalledWith("note_1", {
      title: "Desk rules",
      body: "no chasing, ever",
    }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(apiMock.deleteNote).toHaveBeenCalledWith("note_1"));
  expect(await screen.findByText("No notes yet")).toBeInTheDocument();
});

it("creates a note from the empty state", async () => {
  apiMock.listNotes.mockResolvedValue({ status: "ok", notes: [] });
  apiMock.createNote.mockResolvedValue({
    status: "ok",
    note: { ...note, id: "note_2", title: "", body: "" },
  });

  render(<Notes />);

  expect(await screen.findByText("No notes yet")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "New note" }));

  await waitFor(() => expect(apiMock.createNote).toHaveBeenCalled());
  expect(await screen.findByPlaceholderText("Note title")).toBeInTheDocument();
});
