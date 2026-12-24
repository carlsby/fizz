/**
 * What the interface shows for each cleaner. The Rust side (src-tauri/src/cleaners) decides what a
 * cleaner finds and how safe it is; this adds the name, the explanations and an icon. The texts are
 * English and translated where they are shown.
 */
import { Bug, FolderClock, Globe, Images, type LucideIcon } from "lucide-react";

export interface CleanerText {
  id: string;
  name: string;
  /** What it contains. */
  description: string;
  /** What happens if it is removed. */
  whenRemoved: string;
  icon: LucideIcon;
}

export const CLEANERS: CleanerText[] = [
  {
    id: "temp",
    name: "Temporary files",
    description: "Files programs and installers leave in your temp folder.",
    whenRemoved: "Nothing you will notice. Files a program still has open are skipped.",
    icon: FolderClock,
  },
  {
    id: "browsers",
    name: "Browser caches",
    description:
      "Cached pages, scripts and images from Chrome, Edge, Brave and Firefox. Cookies, history and passwords are not touched.",
    whenRemoved: "Websites load a little slower the first time, until the cache fills again.",
    icon: Globe,
  },
  {
    id: "thumbnails",
    name: "Thumbnail cache",
    description: "The small previews File Explorer keeps of your pictures and videos.",
    whenRemoved:
      "Explorer draws the previews again as you browse. The files it has open are skipped.",
    icon: Images,
  },
  {
    id: "crash-dumps",
    name: "Crash dumps",
    description: "Memory dumps Windows saves when a program crashes.",
    whenRemoved: "Nothing, unless you are about to send a crash to a program's developer.",
    icon: Bug,
  },
];

export function cleanerText(id: string): CleanerText {
  return (
    CLEANERS.find((c) => c.id === id) ?? {
      id,
      name: id,
      description: "",
      whenRemoved: "",
      icon: FolderClock,
    }
  );
}
