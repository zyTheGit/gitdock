import type { IconSpec } from "./types";

export const wrap = {
  viewBox: "0 0 24 24",
  strokeWidth: 1.7,
  children: (
    <>
      <path d="M4.5 7.5h15M4.5 12h10.5a3 3 0 0 1 0 6H10.5" />
      <path d="M12.75 15.75 10.5 18l2.25 2.25" />
    </>
  ),
} satisfies IconSpec;
