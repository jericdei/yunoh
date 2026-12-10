import { REACTIONS, type Reaction } from "@yunoh/shared";

interface ReactMedia {
  label: string;
  video: string;
  badge: string;
}

/** The files of each reaction, in `public/reacts`. */
export const REACT_MEDIA = Object.fromEntries(
  REACTIONS.map((id) => [
    id,
    { label: id[0]!.toUpperCase() + id.slice(1), video: `/reacts/${id}.mp4`, badge: `/reacts/${id}-badge.jpg` },
  ]),
) as Record<Reaction, ReactMedia>;
