import { APP_COLORS } from "@fizz/theme";

/** The Ploof mark: the same family as Noot and Bloop. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-label="Ploof">
      <rect width="128" height="128" rx="33" fill={APP_COLORS.ploof} />
      <path
        fill="#fff"
        d="M34 31H49V101H34Z M36 60A29 29 0 1 1 94 60A29 29 0 1 1 36 60Z M49 60A15.5 15 0 1 0 80 60A15.5 15 0 1 0 49 60Z"
      />
      <circle cx="94" cy="30" r="7" fill="#ffd2c2" />
    </svg>
  );
}
