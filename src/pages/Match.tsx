import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { create } from "zustand";
import { CallLine } from "../components/Crisis";
import { ErrorNotice } from "../components/feedback";
import { Button, Check, CheckGroup, focusInvalid, RadioGroup } from "../components/form";
import { Icon } from "../components/Icon";
import { Page } from "../components/Shell";
import { TherapistRow } from "../components/TherapistRow";
import { useLang, useT } from "../i18n";
import { api } from "../lib/api";
import { NUMBERS } from "../lib/numbers";
import { onLogOut } from "../lib/auth";
import { openCrisis } from "../lib/crisis";
import { useFormat } from "../lib/format";
import { useAction, useFocusOn, useTitle } from "../lib/hooks";
import { SPECIALTIES, type Match as MatchRow, type Quiz } from "../lib/types";
import { topicsOf } from "../lib/words";

// Kept in memory so Back from a profile returns to the results. Never written to storage or the address bar.
// `risk` only decides whether this page shows people to call. It is not part of `quiz`, which is what gets sent.
type Priority = Quiz["priority"];
type Answers = Omit<Quiz, "priority"> & { priority: Priority | "" }; // nothing is chosen for them there
type State = { step: 0 | 1 | 2 | 3; quiz: Answers; risk: boolean; matches: MatchRow[] };
/** Someone reading in Arabic most likely wants to speak it too. Someone reading English in Egypt often speaks both. */
const blank = (): State => ({
  step: 0,
  quiz: { struggles: [], gender_pref: "any", language: useLang.getState().lang === "ar" ? "ar" : "any", priority: "" },
  risk: false,
  matches: [],
});
const useQuiz = create<State>(blank);
onLogOut(() => useQuiz.setState(blank())); // the next person at this screen sees none of it
const answer = (p: Partial<Answers>) => useQuiz.setState((s) => ({ quiz: { ...s.quiz, ...p } }));
const go = (step: number) => {
  useQuiz.setState({ step: step as State["step"] });
  scrollTo({ top: 0, behavior: "instant" });
};

const speaks = (x: MatchRow, q: Answers) => q.language === "any" || x.therapist.languages.includes(q.language);
const onTopic = (x: MatchRow, q: Answers) => q.struggles.some((s) => s === "other" || x.therapist.specialties.includes(s));
const asAsked = (x: MatchRow, q: Answers) =>
  onTopic(x, q) && speaks(x, q) && (q.gender_pref === "any" || x.therapist.gender === q.gender_pref);

function Fit({ match: { therapist: x }, quiz }: { match: MatchRow; quiz: Answers }) {
  const t = useT();
  const m = t.match;
  const f = useFormat();
  const both = quiz.struggles.filter((s) => x.specialties.includes(s));
  const shared = topicsOf(both).map((s) => t.specialties[s].toLocaleLowerCase(t.locale));
  const spoken = f.list(x.languages.map((l) => t.languages[l]));
  const lines: [boolean, string][] = [
    shared.length ? [true, m.helpsWith(shared.join(m.listAnd))] : both.length ? [true, m.openTo] : [false, m.notSpecialty],
    quiz.language === "any" || x.languages.includes(quiz.language)
      ? [true, m.speaks(spoken)]
      : [false, m.notLanguage(t.languages[quiz.language])],
  ];
  if (quiz.gender_pref !== "any") lines.push(x.gender === quiz.gender_pref ? [true, m.isGender[quiz.gender_pref]] : [false, m.notGender]);
  return (
    <ul className="fit small">
      {lines.map(([ok, text]) => (
        <li key={text} className={`check-line ${ok ? "" : "check-line-no"}`}>
          <Icon name={ok ? "check" : "minus"} size={14} />
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Shown in full, and brought into view, where they ticked the box. */
function PeopleToCall() {
  const t = useT();
  const m = t.match;
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    // in braces: newer browsers answer with a promise, and React would later try to call whatever an effect returns
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <aside ref={box} className="help-panel on-olive stack">
      <h2>{m.helpTitle}</h2>
      <p>{m.helpBody}</p>
      <CallLine first label={t.crisis.hotline} note={t.crisis.hotlineNote} number={NUMBERS.hotline} />
      <p>{t.crisis.already}</p>
      <p>{m.helpLater}</p>
      <div>
        <Button variant="text" onClick={openCrisis}>
          {m.helpMore}
        </Button>
      </div>
    </aside>
  );
}

/** On the screens after that: the number stays, and nothing says what was ticked. */
function HelpLine() {
  const t = useT();
  return (
    <aside className="help-line" aria-label={t.crisis.hotline}>
      <a href={`tel:${NUMBERS.hotline}`}>
        {t.crisis.hotline} <b className="ltr">{NUMBERS.hotline}</b>
      </a>
      <Button variant="text" onClick={openCrisis}>
        {t.match.helpMore}
      </Button>
    </aside>
  );
}

function Results() {
  const t = useT();
  const m = t.match;
  const { quiz, risk, matches } = useQuiz();
  const fitting = matches.filter((x) => asAsked(x, quiz));
  const others = matches.filter((x) => !asAsked(x, quiz));
  const list = (rows: MatchRow[], level: "h2" | "h3") => (
    <ul className="t-list">
      {rows.map((x) => (
        <TherapistRow key={x.therapist.id} therapist={x.therapist} nextSlot={x.next_slot} level={level}>
          <Fit match={x} quiz={quiz} />
        </TherapistRow>
      ))}
    </ul>
  );
  return (
    <>
      {risk && <HelpLine />}
      {!matches.length ? <p>{m.emptyBody}</p> : fitting.length ? list(fitting, "h2") : <p>{m.noneFit}</p>}
      {others.length > 0 && (
        <section className="stack after">
          <h2>{m.others}</h2>
          <p>
            {m.othersBody} <span aria-hidden="true">{m.othersDash}</span>
          </p>
          {list(others, "h3")}
        </section>
      )}
      <div className="row after">
        <Button onClick={() => go(0)}>{m.change}</Button>
        <Link className="btn btn-text" to="/therapists">
          {m.all}
        </Link>
      </div>
    </>
  );
}

const PRIORITIES = ["experience", "affordability", "availability"] as const;

export default function Match() {
  const t = useT();
  const m = t.match;
  const { step, quiz, risk, matches } = useQuiz();
  useTitle(step === 3 ? m.resultsPage : m.pageTitle);
  const { busy, error, run } = useAction();
  const heading = useFocusOn(step);
  const [tried, setTried] = useState(false);
  // What they ticked about harming themselves is forgotten as soon as they leave this page, and so are questions
  // answered only in part. The results stay, for Back from a profile.
  useEffect(() => () => useQuiz.setState((s) => (s.step === 3 ? { risk: false } : blank())), []);
  const title = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="no-ring" aria-describedby={step < 3 ? "quiz-step" : undefined}>
      {text}
    </h1>
  );

  if (step === 3)
    return (
      <Page>
        <div className="page-head">
          {title(matches.length ? m.resultsTitle(matches.filter((x) => asAsked(x, quiz)).length || matches.length) : m.emptyTitle)}
          {matches.length > 0 && quiz.priority && (
            <p>
              {quiz.language === "any" && quiz.gender_pref === "any" ? m.order[quiz.priority] : `${m.prefsFirst} ${m.order[quiz.priority]}`}
            </p>
          )}
        </div>
        <Results />
      </Page>
    );

  const next = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { priority } = quiz;
    // someone who ticked only that they thought of harming themselves has said enough to go on
    if (step === 0 && risk && !quiz.struggles.length) answer({ struggles: ["other"] });
    else if (step === 0 ? !quiz.struggles.length : step === 2 && !priority) {
      setTried(true);
      return focusInvalid(e.currentTarget);
    }
    setTried(false);
    if (step < 2) return go(step + 1);
    void run(async () => {
      useQuiz.setState({ matches: await api<MatchRow[]>("/match", { method: "POST", auth: false, json: quiz }) });
      go(3);
    });
  };
  const full = quiz.struggles.length >= 2;
  return (
    <Page narrow>
      <p className="quiz-head" id="quiz-step">
        {m.step(step + 1, 3)}
      </p>
      <form className="stack quiz" noValidate onSubmit={next}>
        {step === 0 && (
          <>
            <CheckGroup
              legend={title(m.q1)}
              hint={full ? m.q1Full : m.q1Hint}
              error={tried && !quiz.struggles.length ? m.q1Bad : null}
              liveHint
              layout="half"
              value={quiz.struggles}
              onChange={(struggles) => answer({ struggles })}
              options={SPECIALTIES.map((s) => ({ value: s, label: t.specialties[s], disabled: full && !quiz.struggles.includes(s) }))}
            />
            <Check label={m.risk} hint={m.riskHint} checked={risk} onChange={(e) => useQuiz.setState({ risk: e.target.checked })} />
            {/* there before it is needed, or what appears in it may not be read out */}
            <div role="status">{risk && <PeopleToCall />}</div>
          </>
        )}
        {step === 1 && (
          <>
            {title(m.q2)}
            <RadioGroup
              legend={m.language}
              value={quiz.language}
              onChange={(language) => answer({ language })}
              options={[
                { value: "any", label: m.either },
                { value: "ar", label: t.languages.ar },
                { value: "en", label: t.languages.en },
              ]}
            />
            <RadioGroup
              legend={m.gender}
              value={quiz.gender_pref}
              onChange={(gender_pref) => answer({ gender_pref })}
              options={[
                { value: "any", label: m.any },
                { value: "female", label: m.female },
                { value: "male", label: m.male },
              ]}
            />
          </>
        )}
        {step === 2 && (
          <RadioGroup<Priority | "">
            legend={title(m.q3)}
            layout="stack"
            error={tried && !quiz.priority ? m.q3Bad : null}
            value={quiz.priority}
            onChange={(priority) => answer({ priority })}
            options={PRIORITIES.map((v) => ({ value: v, label: m.priorities[v][0], note: m.priorities[v][1] }))}
          />
        )}
        {risk && step > 0 && <HelpLine />}
        <ErrorNotice error={error} />
        <div className="row">
          <Button type="submit" variant="primary" busy={busy} busyLabel={m.busy}>
            {step === 2 ? m.submit : t.common.continue}
          </Button>
          {step > 0 && <Button onClick={() => go(step - 1)}>{t.common.back}</Button>}
        </div>
        <p className="small soft">{m.private}</p>
      </form>
    </Page>
  );
}
