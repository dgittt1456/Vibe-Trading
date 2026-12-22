import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, Loader2, Plus, Trash2 } from "lucide-react";
import { api, type Note } from "@/lib/api";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { cn } from "@/lib/utils";

/**
 * Personal notes: a plain scratchpad the user writes for themselves. Notes are
 * stored by the app's own API, so they survive a reload and are not part of any
 * agent context.
 */
export function Notes() {
  const { t } = useTranslation();
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.listNotes();
      const loaded = response.notes ?? [];
      setNotes(loaded);
      setSelectedId((current) => current ?? loaded[0]?.id ?? null);
    } catch (err) {
      console.warn("Failed to load notes", err);
      setError(t("notes.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => notes.find((note) => note.id === selectedId) ?? null,
    [notes, selectedId],
  );

  useEffect(() => {
    setTitle(selected?.title ?? "");
    setBody(selected?.body ?? "");
  }, [selected]);

  const dirty = !!selected && (title !== selected.title || body !== selected.body);

  const selectNote = (note: Note) => {
    setSelectedId(note.id);
    setError(null);
  };

  const createNote = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await api.createNote({ title: "", body: "" });
      setNotes((current) => [response.note, ...current]);
      setSelectedId(response.note.id);
    } catch (err) {
      console.warn("Failed to create note", err);
      setError(t("notes.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async () => {
    if (!selected || !dirty || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await api.updateNote(selected.id, { title, body });
      setNotes((current) => current.map((note) => (note.id === response.note.id ? response.note : note)));
    } catch (err) {
      console.warn("Failed to save note", err);
      setError(t("notes.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const deleteNote = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteNote(selected.id);
      const remaining = notes.filter((note) => note.id !== selected.id);
      setNotes(remaining);
      setSelectedId(remaining[0]?.id ?? null);
    } catch (err) {
      console.warn("Failed to delete note", err);
      setError(t("notes.saveFailed"));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="min-h-screen p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <section className="flex flex-col gap-4 border-b border-border/60 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-md border border-border/60 px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <FileText className="h-3.5 w-3.5" />
              {t("notes.badge")}
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{t("notes.title")}</h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t("notes.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={createNote}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md border border-border/60 px-4 py-2 text-sm font-medium transition hover:bg-muted/60 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {t("notes.newNote")}
          </button>
        </section>

        {error ? (
          <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="rounded-xl border border-border/60 bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
            <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            <p className="mt-3">{t("settings.loading")}</p>
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/60 bg-card p-8 text-center shadow-sm">
            <FileText className="mx-auto h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-sm font-semibold">{t("notes.emptyTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("notes.emptyBody")}</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            <ul className="space-y-1" aria-label={t("notes.title")}>
              {notes.map((note) => {
                const active = note.id === selectedId;
                return (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => selectNote(note)}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "w-full rounded-md px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                        active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <span className="block truncate text-sm font-medium">
                        {note.title.trim() || t("notes.untitled")}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {formatWhen(note.updated_at)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected ? (
              <section className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
                <label className="block">
                  <span className="sr-only">{t("notes.titlePlaceholder")}</span>
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t("notes.titlePlaceholder")}
                    maxLength={200}
                    className="w-full border-0 bg-transparent p-0 text-lg font-semibold outline-none placeholder:text-muted-foreground/60"
                  />
                </label>
                <label className="mt-3 block">
                  <span className="sr-only">{t("notes.bodyPlaceholder")}</span>
                  <textarea
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    placeholder={t("notes.bodyPlaceholder")}
                    maxLength={20000}
                    rows={16}
                    className="w-full resize-y rounded-md border border-border/60 bg-background p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  />
                </label>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    {dirty ? t("notes.unsaved") : t("notes.saved")}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-md border border-border/60 px-3 py-2 text-sm font-medium text-danger transition hover:bg-danger/5 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("notes.delete")}
                    </button>
                    <button
                      type="button"
                      onClick={saveNote}
                      disabled={!dirty || busy}
                      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {t("notes.save")}
                    </button>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={t("notes.deleteTitle")}
        description={t("notes.deleteBody")}
        confirmLabel={t("layout.delete")}
        cancelLabel={t("layout.cancel")}
        tone="destructive"
        onConfirm={deleteNote}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function formatWhen(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Date(time).toLocaleString();
}
