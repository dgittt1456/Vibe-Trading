import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import {
  api,
  type BrokerAccountChoice,
  type LiveBrokerStatus,
  type LiveStatus,
  type MandateProposal,
} from "@/lib/api";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusPill } from "@/components/StatusPill";
import { cn } from "@/lib/utils";

const DEFAULT_SYMBOLS = "AAPL, MSFT, NVDA, GOOGL";

/**
 * Alpaca live-mandate interface: choose the account, set the ceilings, draft the
 * clamped profile menu, then commit one. Drafting never places an order, and a
 * committed mandate only bounds what a runner may do — nothing trades until a
 * runner is started, and the kill switch stops it instantly.
 */
export function AlpacaMandatePanel({
  status,
  onChanged,
}: {
  status: LiveStatus | null;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const alpaca = status?.brokers.find((broker) => broker.auth.broker === "alpaca") ?? null;
  const connected = isAlpacaConnected(alpaca);

  const [accounts, setAccounts] = useState<BrokerAccountChoice[]>([]);
  const [accountRef, setAccountRef] = useState("");
  const [funding, setFunding] = useState("");
  const [maxOrder, setMaxOrder] = useState("");
  const [maxExposure, setMaxExposure] = useState("");
  const [tradesPerDay, setTradesPerDay] = useState("");
  const [symbols, setSymbols] = useState(DEFAULT_SYMBOLS);
  const [proposal, setProposal] = useState<MandateProposal | null>(null);
  const [ordinal, setOrdinal] = useState<number | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<"accounts" | "draft" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!connected) return;
    setBusy("accounts");
    try {
      const response = await api.getLiveAccounts("alpaca");
      const choices = response.accounts ?? [];
      setAccounts(choices);
      setAccountRef((current) => {
        if (current && choices.some((choice) => choice.account_ref === current)) return current;
        return choices.find((choice) => choice.is_default)?.account_ref ?? choices[0]?.account_ref ?? "";
      });
    } catch (err) {
      console.warn("Failed to read Alpaca accounts", err);
      setAccounts([]);
      setError(t("runtime.alpacaAccountsFailed"));
    } finally {
      setBusy(null);
    }
  }, [connected, t]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const fundingValue = Number(funding);
  const canDraft = connected && Number.isFinite(fundingValue) && fundingValue > 0 && busy === null;

  const draft = async () => {
    if (!canDraft) return;
    setBusy("draft");
    setError(null);
    setNotice(null);
    try {
      const next = await api.proposeMandate({
        broker: "alpaca",
        account_funding_usd: fundingValue,
        max_order_notional_usd: toNumber(maxOrder),
        max_total_exposure_usd: toNumber(maxExposure),
        max_trades_per_day: toInteger(tradesPerDay),
        instruments: ["equity"],
        universe: splitSymbols(symbols),
        flatten_on_halt: false,
      });
      setProposal(next);
      setOrdinal(next.profiles[0]?.ordinal ?? null);
    } catch (err) {
      console.warn("Failed to draft an Alpaca mandate", err);
      setProposal(null);
      setError(err instanceof Error ? err.message : t("runtime.alpacaDraftFailed"));
    } finally {
      setBusy(null);
    }
  };

  const commit = async () => {
    if (!proposal || ordinal === null || !accountRef) return;
    setBusy("commit");
    setError(null);
    try {
      await api.commitMandate({
        broker: "alpaca",
        proposal_id: proposal.proposal_id,
        selected_ordinal: ordinal,
        consent_ack: true,
        account_ref: accountRef,
      });
      setNotice(t("runtime.alpacaCommitted"));
      setProposal(null);
      setOrdinal(null);
      setConsent(false);
      await onChanged();
    } catch (err) {
      console.warn("Failed to commit an Alpaca mandate", err);
      setError(err instanceof Error ? err.message : t("runtime.alpacaCommitFailed"));
    } finally {
      setBusy(null);
      setConfirmOpen(false);
    }
  };

  const selectedProfile = proposal?.profiles.find((profile) => profile.ordinal === ordinal) ?? null;
  const mandate = alpaca?.mandate ?? null;

  return (
    <section className="rounded-xl border border-border/60 bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t("runtime.alpacaTitle")}</h2>
            <StatusPill
              label={connected ? t("runtime.alpacaConnected") : t("runtime.alpacaNotConnected")}
              tone={connected ? "success" : "neutral"}
            />
            {mandate ? <StatusPill label={t("runtime.alpacaMandateActive")} tone="warning" /> : null}
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("runtime.alpacaSubtitle")}</p>
        </div>
      </div>

      {!connected ? (
        <div className="mt-4 rounded-lg border border-dashed border-border/60 bg-muted/40 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <ShieldOff className="h-4 w-4" aria-hidden="true" />
            {t("runtime.alpacaConnectTitle")}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{t("runtime.alpacaConnectBody")}</p>
        </div>
      ) : (
        <>
          <p className="mt-3 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            {t("runtime.alpacaInactiveNote")}
          </p>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Field label={t("runtime.alpacaAccount")}>
              <select
                value={accountRef}
                onChange={(event) => setAccountRef(event.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              >
                {accounts.length === 0 ? <option value="">{t("runtime.alpacaNoAccounts")}</option> : null}
                {accounts.map((choice) => (
                  <option key={choice.account_ref} value={choice.account_ref}>
                    {choice.label || choice.account_ref}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("runtime.alpacaFunding")}>
              <input
                value={funding}
                onChange={(event) => setFunding(event.target.value)}
                inputMode="decimal"
                placeholder="10000"
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              />
            </Field>
            <Field label={t("runtime.alpacaMaxOrder")}>
              <input
                value={maxOrder}
                onChange={(event) => setMaxOrder(event.target.value)}
                inputMode="decimal"
                placeholder={t("runtime.alpacaOptional")}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              />
            </Field>
            <Field label={t("runtime.alpacaMaxExposure")}>
              <input
                value={maxExposure}
                onChange={(event) => setMaxExposure(event.target.value)}
                inputMode="decimal"
                placeholder={t("runtime.alpacaOptional")}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              />
            </Field>
            <Field label={t("runtime.alpacaTradesPerDay")}>
              <input
                value={tradesPerDay}
                onChange={(event) => setTradesPerDay(event.target.value)}
                inputMode="numeric"
                placeholder={t("runtime.alpacaOptional")}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              />
            </Field>
            <Field label={t("runtime.alpacaSymbols")}>
              <input
                value={symbols}
                onChange={(event) => setSymbols(event.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={draft}
              disabled={!canDraft}
              className="inline-flex items-center gap-2 rounded-md border border-border/60 px-4 py-2 text-sm font-medium transition hover:bg-muted/60 disabled:opacity-50"
            >
              {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {t("runtime.alpacaDraft")}
            </button>
            {mandate ? (
              <span className="text-xs text-muted-foreground">
                {t("runtime.alpacaCurrentMandate", { account: mandate.account_ref || t("runtime.unrecorded") })}
              </span>
            ) : null}
          </div>

          {proposal ? (
            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t("runtime.alpacaProfilesTitle")}
              </p>
              <div className="grid gap-2 md:grid-cols-3">
                {proposal.profiles.map((profile) => {
                  const active = profile.ordinal === ordinal;
                  return (
                    <button
                      key={profile.ordinal}
                      type="button"
                      onClick={() => setOrdinal(profile.ordinal)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-lg border p-3 text-start text-sm transition",
                        active
                          ? "border-primary bg-primary/5 ring-1 ring-primary/40"
                          : "border-border/60 hover:bg-muted/40",
                      )}
                    >
                      <span className="block font-medium capitalize">{profile.label}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {t("runtime.alpacaProfileOrder", { amount: formatUsd(profile.max_order_usd) })}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t("runtime.alpacaProfileDaily", { count: profile.daily_trade_cap })}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setConsent(false);
                  setConfirmOpen(true);
                }}
                disabled={ordinal === null || !accountRef || busy !== null}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {t("runtime.alpacaCommit")}
              </button>
            </div>
          ) : null}
        </>
      )}

      {notice ? (
        <p role="status" className="mt-3 inline-flex items-center gap-2 text-sm text-success">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 inline-flex items-center gap-2 text-sm text-danger">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title={t("runtime.alpacaCommitTitle")}
        description={t("runtime.alpacaCommitBody")}
        confirmLabel={t("runtime.alpacaCommit")}
        cancelLabel={t("layout.cancel")}
        tone="destructive"
        confirmDisabled={!consent}
        onConfirm={() => void commit()}
        onCancel={() => setConfirmOpen(false)}
      >
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5"
          />
          <span>{t("runtime.alpacaConsent")}</span>
        </label>
        {selectedProfile ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("runtime.alpacaProfileOrder", { amount: formatUsd(selectedProfile.max_order_usd) })} ·{" "}
            {t("runtime.alpacaProfileDaily", { count: selectedProfile.daily_trade_cap })}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}

const CONNECTED_STATES = new Set([
  "connected",
  "account_checked",
  "positions_checked",
  "setup_checked",
  "sandbox_positions_checked",
]);

function isAlpacaConnected(broker: LiveBrokerStatus | null): boolean {
  if (!broker) return false;
  if (broker.auth.configured === false) return false;
  return CONNECTED_STATES.has(broker.auth.connection_state ?? "");
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function toNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function toInteger(value: string): number | null {
  const parsed = toNumber(value);
  return parsed === null ? null : Math.max(1, Math.round(parsed));
}

function splitSymbols(value: string): string[] {
  const symbols = value
    .split(/[\s,]+/)
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(Boolean);
  return symbols.length ? Array.from(new Set(symbols)) : ["AAPL"];
}

function formatUsd(value: number): string {
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
