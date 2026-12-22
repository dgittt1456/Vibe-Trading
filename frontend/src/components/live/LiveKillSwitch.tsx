import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, OctagonX, ShieldAlert } from "lucide-react";
import { api, type LiveStatus } from "@/lib/api";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusPill } from "@/components/StatusPill";

/**
 * The live-trading kill switch. Tripping it halts every broker at once; the
 * backend checks the halt flag before any order leaves the process, so this is
 * the fastest way to stop trading.
 */
export function LiveKillSwitch({
  status,
  onChanged,
}: {
  status: LiveStatus;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"halt" | "resume" | null>(null);

  const halted = status.global_halted;

  const act = async (action: "halt" | "resume") => {
    setBusy(true);
    setError(null);
    try {
      if (action === "halt") await api.haltLive(undefined, undefined, t("runtime.killReason"));
      else await api.resumeLive();
      await onChanged();
    } catch (err) {
      console.warn("Failed to change the live kill switch", err);
      setError(t("runtime.killFailed"));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <section
      className={
        halted
          ? "rounded-xl border border-danger/40 bg-danger/5 p-5 shadow-sm"
          : "rounded-xl border border-border/60 bg-card p-5 shadow-sm"
      }
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {halted ? (
              <OctagonX className="h-5 w-5 text-danger" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold">{t("runtime.killTitle")}</h2>
            <StatusPill label={halted ? t("runtime.killHalted") : t("runtime.killClear")} tone={halted ? "danger" : "success"} />
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {halted ? t("runtime.killHaltedBody") : t("runtime.killClearBody")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirm(halted ? "resume" : "halt")}
          disabled={busy}
          className={
            halted
              ? "inline-flex items-center justify-center gap-2 rounded-md border border-border/60 bg-card px-4 py-2 text-sm font-medium transition hover:bg-muted/60 disabled:opacity-50"
              : "inline-flex items-center justify-center gap-2 rounded-md bg-danger px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          }
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <OctagonX className="h-4 w-4" />}
          {halted ? t("runtime.killResume") : t("runtime.killHalt")}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "resume" ? t("runtime.killResumeTitle") : t("runtime.killHaltTitle")}
        description={confirm === "resume" ? t("runtime.killResumeBody") : t("runtime.killHaltBody")}
        confirmLabel={confirm === "resume" ? t("runtime.killResumeConfirm") : t("runtime.killHaltConfirm")}
        cancelLabel={t("layout.cancel")}
        tone={confirm === "resume" ? "primary" : "destructive"}
        onConfirm={() => {
          if (confirm) void act(confirm);
        }}
        onCancel={() => setConfirm(null)}
      />
    </section>
  );
}
