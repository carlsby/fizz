/**
 * What the interface shows for each cleaner. The Rust side (src-tauri/src/cleaners) decides what a
 * cleaner finds and how safe it is; this adds the name, the explanations and an icon. The texts are
 * English and translated where they are shown.
 */
import {
  Bug,
  FolderClock,
  FolderCode,
  Globe,
  Images,
  Package,
  type LucideIcon,
} from "lucide-react";

export type CleanerArea = "clean" | "developer";

export interface CleanerText {
  id: string;
  /** The view the cleaner is shown in. */
  area: CleanerArea;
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
    area: "clean",
    name: "Temporary files",
    description: "Files programs and installers leave in your temp folder.",
    whenRemoved: "Nothing you will notice. Files a program still has open are skipped.",
    icon: FolderClock,
  },
  {
    id: "browsers",
    area: "clean",
    name: "Browser caches",
    description:
      "Cached pages, scripts and images from Chrome, Edge, Brave and Firefox. Cookies, history and passwords are not touched.",
    whenRemoved: "Websites load a little slower the first time, until the cache fills again.",
    icon: Globe,
  },
  {
    id: "thumbnails",
    area: "clean",
    name: "Thumbnail cache",
    description: "The small previews File Explorer keeps of your pictures and videos.",
    whenRemoved:
      "Explorer draws the previews again as you browse. The files it has open are skipped.",
    icon: Images,
  },
  {
    id: "crash-dumps",
    area: "clean",
    name: "Crash dumps",
    description: "Memory dumps Windows saves when a program crashes.",
    whenRemoved: "Nothing, unless you are about to send a crash to a program's developer.",
    icon: Bug,
  },
  {
    id: "build-folders",
    area: "developer",
    name: "Build folders",
    description:
      "node_modules, Rust target, Unity Library and other build folders in your projects, oldest project first. Projects changed in the last 30 days start unticked.",
    whenRemoved:
      "The project needs installing or building again before it runs, which takes time and may download a lot.",
    icon: FolderCode,
  },
  {
    id: "package-caches",
    area: "developer",
    name: "Package caches",
    description:
      "Packages npm, Cargo, Gradle, NuGet and pip keep so they need not download them again.",
    whenRemoved: "The next install or build downloads the packages it needs again.",
    icon: Package,
  },
];

export function cleanerText(id: string): CleanerText {
  return (
    CLEANERS.find((c) => c.id === id) ?? {
      id,
      area: "clean",
      name: id,
      description: "",
      whenRemoved: "",
      icon: FolderClock,
    }
  );
}
