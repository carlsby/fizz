import {
  Clock,
  Code2,
  FileText,
  Globe,
  Home,
  KeyRound,
  MonitorSmartphone,
  Search,
  Settings,
  SquareTerminal,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import HomePage from "@/features/home/Home";

export type ToolCategory = "DNS" | "Network" | "Utilities" | "App";

export interface ToolProps {
  tabId: string;
}

export interface ToolDef {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  icon: LucideIcon;
  keywords?: string;
  hidden?: boolean;
  component: LazyExoticComponent<ComponentType<ToolProps>>;
}

const L = (f: () => Promise<{ default: ComponentType<ToolProps> }>) => lazy(f);

export const TOOLS: ToolDef[] = [
  {
    id: "home",
    name: "Home",
    description: "Start page",
    category: "App",
    icon: Home,
    hidden: true,
    component: L(() => Promise.resolve({ default: HomePage })),
  },
  {
    id: "settings",
    name: "Settings",
    description: "Appearance, terminal, defaults and data",
    category: "App",
    icon: Settings,
    hidden: true,
    keywords: "preferences options theme font accent shortcuts",
    component: L(() => import("@/features/settings/Settings")),
  },

  // DNS
  {
    id: "dns",
    name: "DNS Lookup",
    description: "All record types via the native resolver, nslookup or Resolve-DnsName",
    category: "DNS",
    icon: Search,
    keywords: "a aaaa mx txt cname ns soa caa srv ptr resolver nslookup",
    component: L(() => import("@/features/dns/DnsLookup")),
  },
  {
    id: "whois",
    name: "WHOIS",
    description: "Who holds a domain, IP range or AS number",
    category: "DNS",
    icon: Globe,
    keywords: "registrar whois domain owner expiry",
    component: L(() => import("@/features/network/Whois")),
  },

  // Network
  {
    id: "public-ip",
    name: "Public IP",
    description: "Your public IPv4 and IPv6 addresses",
    category: "Network",
    icon: Wifi,
    keywords: "external ip address whatismyip",
    component: L(() => import("@/features/network/PublicIp")),
  },
  {
    id: "lan",
    name: "Network Devices",
    description: "Everything connected to the same network as you",
    category: "Network",
    icon: MonitorSmartphone,
    keywords: "lan scan devices arp local network who is connected router",
    component: L(() => import("@/features/network/NetworkDevices")),
  },

  // Utilities
  {
    id: "terminal-runner",
    name: "Command Runner",
    description: "Run commands with live output, history and side-by-side comparison",
    category: "Utilities",
    icon: SquareTerminal,
    keywords: "run shell command wsl powershell cmd compare output",
    component: L(() => import("@/features/env/CommandRunner")),
  },
  {
    id: "password",
    name: "Password Generator",
    description: "Strong random passwords and PINs",
    category: "Utilities",
    icon: KeyRound,
    keywords: "password pin random generate secure",
    component: L(() => import("@/features/utils/PasswordGenerator")),
  },
  {
    id: "snippets",
    name: "Snippets",
    description: "Reusable code snippets stored locally",
    category: "Utilities",
    icon: Code2,
    keywords: "snippets code library",
    component: L(() => import("@/features/utils/Snippets")),
  },
  {
    id: "markdown",
    name: "Markdown Preview",
    description: "Write Markdown with a live preview",
    category: "Utilities",
    icon: FileText,
    keywords: "markdown md preview",
    component: L(() => import("@/features/utils/MarkdownPreview")),
  },
  {
    id: "timestamp",
    name: "Timestamp Converter",
    description: "Unix timestamps to dates and back",
    category: "Utilities",
    icon: Clock,
    keywords: "unix epoch time date iso",
    component: L(() => import("@/features/utils/TimestampConverter")),
  },
];

export const CATEGORIES: ToolCategory[] = ["DNS", "Network", "Utilities"];

export const CATEGORY_ICON: Record<ToolCategory, LucideIcon> = {
  DNS: Search,
  Network: Globe,
  Utilities: Code2,
  App: Home,
};

const byId = new Map(TOOLS.map((t) => [t.id, t]));
export const getTool = (id: string) => byId.get(id);
