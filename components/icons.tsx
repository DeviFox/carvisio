import { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement>;

const base: Props = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

export function GarageIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M3 10.5 12 4l9 6.5" />
      <path d="M5 10v9h14v-9" />
      {/* Sectional garage door: a square opening with horizontal panels. */}
      <path d="M8 19v-8h8v8" />
      {/* Thinner panel lines, so they stay apart at 20px instead of filling the door. */}
      <path d="M8 13.7h8M8 16.3h8" strokeWidth={1.2} />
    </svg>
  );
}

export function CarIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M4 13.5 6.3 8.2A2 2 0 0 1 8.1 7h7.8a2 2 0 0 1 1.8 1.2L20 13.5" />
      <rect x="3" y="13.5" width="18" height="5.5" rx="1.2" />
      <circle cx="7.5" cy="18.5" r="1.4" />
      <circle cx="16.5" cy="18.5" r="1.4" />
    </svg>
  );
}

export function PhoneIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <rect x="6" y="2.5" width="12" height="19" rx="2" />
      <path d="M11 18.5h2" />
    </svg>
  );
}

export function ShareIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M12 15V3m-4 4 4-4 4 4" />
      <path d="M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" />
    </svg>
  );
}

export function AddToHomeIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7" />
      <path d="M18 15v8m-4-4h8" />
    </svg>
  );
}

export function BellIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2.1 2.1 0 0 0 4 0M3.3 7a8.6 8.6 0 0 1 1.4-3.5M20.7 7a8.6 8.6 0 0 0-1.4-3.5" />
    </svg>
  );
}

export function LayersIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
    </svg>
  );
}

export function RepeatIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="m17 2 4 4-4 4M21 6H7a4 4 0 0 0-4 4v1" />
      <path d="m7 22-4-4 4-4M3 18h14a4 4 0 0 0 4-4v-1" />
    </svg>
  );
}

export function HistoryIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M3 12a9 9 0 1 0 2.3-6" />
      <path d="M3 4v4h4" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function WifiOffIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M3 3l18 18M2 8.8a16 16 0 0 1 3.8-2.4m4-1.2A16 16 0 0 1 22 8.8M5 12.9a11 11 0 0 1 4.5-2.3m7.1.7a11 11 0 0 1 2.4 1.6M8.5 16.4a5.5 5.5 0 0 1 6.1-.6M12 20h.01" />
    </svg>
  );
}

export function CalendarClockIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M7 3v4m9-4v4M3 9h17m0 1V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h4" />
      <circle cx="16" cy="16" r="5" />
      <path d="M16 13.5v2.7l1.5 1" />
    </svg>
  );
}

export function NewsIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 9h8M8 13h8M8 17h4" />
    </svg>
  );
}

export function LightbulbIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M9 17v-1.2c0-1-.5-1.7-1.2-2.5a6 6 0 1 1 8.4 0c-.7.8-1.2 1.5-1.2 2.5V17zM10 20h4M11 22h2" />
    </svg>
  );
}

export function SettingsIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="2.6" />
      <path d="M19.4 14.5a1.5 1.5 0 0 0 .3 1.6l.1.1a1.8 1.8 0 1 1-2.5 2.5l-.1-.1a1.5 1.5 0 0 0-1.6-.3 1.5 1.5 0 0 0-.9 1.4V20a1.8 1.8 0 1 1-3.6 0v-.1a1.5 1.5 0 0 0-.9-1.4 1.5 1.5 0 0 0-1.6.3l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.5 1.5 0 0 0 .3-1.6 1.5 1.5 0 0 0-1.4-.9H4a1.8 1.8 0 1 1 0-3.6h.1a1.5 1.5 0 0 0 1.4-.9 1.5 1.5 0 0 0-.3-1.6l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.5 1.5 0 0 0 1.6.3h.1a1.5 1.5 0 0 0 .9-1.4V4a1.8 1.8 0 1 1 3.6 0v.1a1.5 1.5 0 0 0 .9 1.4 1.5 1.5 0 0 0 1.6-.3l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.5 1.5 0 0 0-.3 1.6v.1a1.5 1.5 0 0 0 1.4.9H20a1.8 1.8 0 1 1 0 3.6h-.1a1.5 1.5 0 0 0-1.4.9z" />
    </svg>
  );
}

export function PlusIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function ArrowLeftIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  );
}

export function ArrowRightIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function ChevronDownIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CloseIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M6 6l12 12" />
      <path d="M18 6l-12 12" />
    </svg>
  );
}

export function TrashIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M4 7h16" />
      <path d="M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
      <path d="M6 7l.9 12.1A1 1 0 0 0 7.9 20h8.2a1 1 0 0 0 1-.9L18 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

export function PencilIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M15.5 5.5l3 3" />
      <path d="M4 20l1-4L16.2 4.8a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L8 19z" />
    </svg>
  );
}

export function HelpIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7" />
      <path d="M12 17.2v.1" />
    </svg>
  );
}

export function UserIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.2 3.9-5 7-5s5.8 1.8 7 5" />
    </svg>
  );
}

export function UsersIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1M16 5a3 3 0 0 1 0 6m5 8v-1a4 4 0 0 0-3.2-3.9" />
    </svg>
  );
}

export function EyeIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.75" />
    </svg>
  );
}

export function EyeOffIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.6 3.4" />
      <path d="M6.5 7.6C3.9 9.3 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1" />
      <path d="M10 10.2a2.75 2.75 0 0 0 3.8 3.8" />
      <path d="M3.5 3.5l17 17" />
    </svg>
  );
}

export function SunIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="3.75" />
      <path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3" />
    </svg>
  );
}

export function MoonIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5 7.8 7.8 0 1 0 19.5 14.6Z" />
    </svg>
  );
}

// "Как в системе": a screen whose left half is lit and right half is not.
export function ThemeAutoIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <rect x="3" y="4.5" width="18" height="12.5" rx="2" />
      <path d="M12 4.5V17" />
      <path d="M12 4.5h7a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-7Z" fill="currentColor" stroke="none" />
      <path d="M8.5 20.5h7" />
    </svg>
  );
}

export function CheckIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M4 12.5 10 18 20 7" />
    </svg>
  );
}

export function CheckCircleIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.7 2.7L16 9.4" />
    </svg>
  );
}

export function AlertCircleIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <path d="M12 16.4v.1" strokeWidth={2.25} />
    </svg>
  );
}

// A page with a fold and an arrow out of it: export the car's history.
export function ExportIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z" />
      <path d="M13 3v6h6" />
      <path d="M12 12.5v5M9.5 15l2.5 2.5 2.5-2.5" />
    </svg>
  );
}

export function MoreIcon(p: Props) {
  return (
    <svg {...base} {...p} fill="currentColor" stroke="none">
      <circle cx="12" cy="5" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="12" cy="19" r="1.6" />
    </svg>
  );
}

// A globe: the language switch.
export function GlobeIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9s1.2-6.5 3.6-9z" />
    </svg>
  );
}

// A speech bubble: "write to us".
export function MessageIcon(p: Props) {
  return (
    <svg {...base} {...p}>
      <path d="M6 4h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 3.5V17H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </svg>
  );
}
