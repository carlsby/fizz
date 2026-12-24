import { APP_COLORS } from "@fizz/theme";

/** The Bloop mark — same family as Noot: rounded square, geometric lowercase letter and a small blip. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-label="Bloop">
      <rect width="128" height="128" rx="33" fill={APP_COLORS.bloop} />
      <path
        fill="#fff"
        d="M34 27H49V98H34Z M36 70A29 29 0 1 1 94 70A29 29 0 1 1 36 70Z M49 70A15.5 15 0 1 0 80 70A15.5 15 0 1 0 49 70Z"
      />
      <circle cx="94" cy="30" r="7" fill="#b4efe7" />
    </svg>
  );
}
