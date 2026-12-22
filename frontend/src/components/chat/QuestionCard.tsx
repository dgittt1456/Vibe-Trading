import { useTranslation } from "react-i18next";
import { useState, type FC } from "react";
import { Check } from "lucide-react";

interface Props {
  questionId: string;
  prompt: string;
  options: string[];
  allowFreeText?: boolean;
  /** The answer the thread already recorded for this question, if any. */
  answeredWith?: string;
  onAnswer: (answer: string) => void;
}

/**
 * A question the agent paused its turn to ask. Answering sends the answer as
 * the next prompt, so the card settles once an answer leaves — locally for the
 * live turn and from the thread (`answeredWith`) after a reload.
 */
export const QuestionCard: FC<Props> = ({
  prompt,
  options,
  allowFreeText = true,
  answeredWith,
  onAnswer,
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const answered = sent ?? answeredWith ?? null;

  const answer = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed || answered) return;
    setSent(trimmed);
    onAnswer(trimmed);
  };

  if (answered) {
    return (
      <div className="rounded-xl border border-border/60 bg-muted/35 p-4">
        <p className="text-sm font-medium leading-6">{prompt}</p>
        <p className="mt-2 flex items-start gap-2 text-sm">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className="text-muted-foreground">
            <span className="font-medium text-foreground">{t("agent.questionAnswered")}</span>
            <span className="mx-1.5 text-border" aria-hidden="true">·</span>
            {answered}
          </span>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {t("agent.questionWaiting")}
        </p>
        <p className="mt-1 text-sm font-medium leading-6">{prompt}</p>
      </div>
      <div className="grid gap-1.5" role="group" aria-label={prompt}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => answer(option)}
            className="rounded-lg border border-border/70 bg-card/70 px-3 py-2 text-start text-sm leading-6 transition-colors hover:border-primary/40 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {option}
          </button>
        ))}
      </div>
      {allowFreeText && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            answer(value);
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-lg border border-border/70 bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={t("agent.answerPlaceholder")}
            placeholder={t("agent.answerPlaceholder")}
          />
          <button
            className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            type="submit"
            disabled={!value.trim()}
          >
            {t("agent.send")}
          </button>
        </form>
      )}
    </div>
  );
};
