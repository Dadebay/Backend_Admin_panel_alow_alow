export function NotificationIcon({ kind = "bell" }: { kind?: "bell" | "people" | "devices" | "send" | "plus" | "refresh" | "close" }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "bell" && <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>}
    {kind === "people" && <><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 21v-2a6 6 0 0 0-4-5.65"/></>}
    {kind === "devices" && <><rect x="8" y="3" width="12" height="18" rx="2"/><path d="M15 17h-2M4 17H2V6h3"/></>}
    {kind === "send" && <><path d="m22 2-7 20-4-9-9-4Z"/><path d="m22 2-11 11"/></>}
    {kind === "plus" && <path d="M12 5v14M5 12h14"/>}
    {kind === "refresh" && <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></>}
    {kind === "close" && <path d="m6 6 12 12M18 6 6 18"/>}
  </svg>;
}
