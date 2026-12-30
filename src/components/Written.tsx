/** What the team wrote, paragraph by paragraph: one may be in Arabic and the next in English, each in its own direction. */
export const Written = ({ text }: { text: string | null | undefined }) => (
  <>
    {(text ?? "")
      .split(/\n\s*\n/)
      .filter(Boolean)
      .map((p, i) => (
        <p key={i} dir="auto" className="as-written">
          {p}
        </p>
      ))}
  </>
);
