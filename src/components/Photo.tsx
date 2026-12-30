const SIZES = { wide: [1200, 1800, 2400], tall: [720, 1080] };
type Name = keyof typeof SIZES;
const set = (name: Name) => SIZES[name].map((w) => `/img/${name}-${w}.webp ${w}w`).join(", ");
const last = (name: Name) => `/img/${name}-${SIZES[name].at(-1)}.webp`;

/** The room. Decoration, so it has no alternative text. `phone` is a second crop for narrow screens. */
export function Photo({
  name,
  phone,
  sizes = "100vw",
  first,
  className,
}: {
  name: Name;
  phone?: Name;
  sizes?: string;
  first?: boolean;
  className?: string;
}) {
  return (
    <picture className={className}>
      {phone && <source media="(max-width: 48rem)" srcSet={set(phone)} sizes="100vw" />}
      <img
        src={last(name)}
        srcSet={set(name)}
        sizes={sizes}
        alt=""
        decoding="async"
        {...(first ? { fetchpriority: "high" } : { loading: "lazy" as const })}
      />
    </picture>
  );
}
