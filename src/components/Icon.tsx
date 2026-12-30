import type { SVGProps } from 'react';

export type IconName = 'workshop' | 'circuit' | 'instrument' | 'repair' | 'academy' | 'library' | 'progress' | 'settings' | 'play' | 'pause' | 'reset' | 'save' | 'upload' | 'download' | 'undo' | 'redo' | 'trash' | 'copy' | 'rotate' | 'plus' | 'minus' | 'zoom' | 'fit' | 'grid' | 'wire' | 'cursor' | 'check' | 'close' | 'chevron' | 'arrow' | 'bolt' | 'wave' | 'scope' | 'meter' | 'generator' | 'power' | 'logic' | 'lcr' | 'counter' | 'thermal' | 'tester' | 'hint' | 'book' | 'target' | 'award' | 'clock' | 'search' | 'menu' | 'info' | 'warning' | 'chip' | 'mouse' | 'keyboard' | 'speaker' | 'lamp' | 'motor' | 'usb' | 'sun' | 'moon' | 'more';

const paths: Record<IconName, React.ReactNode> = {
  workshop: <><path d="M4 19h16M6 19V9l6-5 6 5v10"/><path d="M9 19v-6h6v6M3 9h18"/></>,
  circuit: <><circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 12h5l3-7h2M12 12l3 7h2M9 12h10"/></>,
  instrument: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h4M7 16h10"/><circle cx="16" cy="12" r="1"/></>,
  repair: <><path d="m14 6 4-2 2 2-2 4M4 20l7-7M13 5l6 6M3 21l4-1-3-3-1 4Z"/><path d="m8 4 3 3-5 5-3-3 5-5Z"/></>,
  academy: <><path d="m3 9 9-5 9 5-9 5-9-5Z"/><path d="M7 12v5c3 2 7 2 10 0v-5M21 9v6"/></>,
  library: <><path d="M4 4h5v16H4zM10 4h5v16h-5zM16 5l4-1 3 15-4 1z"/></>,
  progress: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/><path d="m3 7 5-4 5 5 7-6"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>,
  play: <path d="m8 5 11 7-11 7V5Z"/>, pause: <><path d="M8 5v14M16 5v14"/></>, reset: <><path d="M4 10a8 8 0 1 1 2 7"/><path d="M4 4v6h6"/></>,
  save: <><path d="M5 3h12l2 2v16H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/></>, download: <><path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/></>,
  undo: <><path d="m9 7-5 5 5 5"/><path d="M4 12h9a6 6 0 0 1 6 6"/></>, redo: <><path d="m15 7 5 5-5 5"/><path d="M20 12h-9a6 6 0 0 0-6 6"/></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></>, copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></>,
  rotate: <><path d="M20 7v5h-5"/><path d="M19 12a7 7 0 1 1-2-5"/></>, plus: <path d="M12 5v14M5 12h14"/>, minus: <path d="M5 12h14"/>,
  zoom: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6M10 7v6"/></>, grid: <><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>, fit: <><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/><rect x="7" y="7" width="10" height="10" rx="1"/></>,
  wire: <><circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h5a3 3 0 0 1 3 3v8a3 3 0 0 0 3 3"/></>, cursor: <path d="m5 3 14 8-6 2-3 6L5 3Z"/>,
  check: <path d="m4 12 5 5L20 6"/>, close: <path d="m6 6 12 12M18 6 6 18"/>, chevron: <path d="m9 5 7 7-7 7"/>, arrow: <><path d="M4 12h16m-6-6 6 6-6 6"/></>,
  bolt: <path d="m13 2-9 12h7l-1 8 9-12h-7l1-8Z"/>, wave: <path d="M2 12c3-8 5 8 8 0s5 8 8 0 3 0 4 0"/>,
  scope: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 14c2-7 4 7 6 0s4 7 6 0"/><path d="M6 8h12"/></>,
  meter: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h3M15 12h1M8 16h8"/></>, generator: <><circle cx="12" cy="12" r="9"/><path d="M7 12c2-6 4 6 6 0s3 4 4 0"/></>,
  power: <><path d="M12 3v9M6 6a8 8 0 1 0 12 0"/></>, logic: <><path d="M4 5h7a5 5 0 0 1 0 10H4zM4 15h7a5 5 0 0 1 0 5H4z"/><path d="M18 10h4M18 17h4"/></>,
  lcr: <><circle cx="12" cy="12" r="9"/><path d="M8 8v8M16 8v8M8 12h8"/></>, counter: <><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 13h2M12 13h2M16 13h1M8 16h8"/></>,
  thermal: <><path d="M10 4a2 2 0 0 1 4 0v9a5 5 0 1 1-4 0V4Z"/><path d="M12 8v8"/><circle cx="12" cy="18" r="2"/></>, tester: <><path d="M4 17 17 4l3 3L7 20H4v-3Z"/><path d="m13 8 3 3M4 4h5M4 8h3"/></>,
  hint: <><path d="M9 18h6M10 22h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4Z"/></>, book: <><path d="M4 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H4zM20 4h-4a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h4z"/></>,
  target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>, award: <><circle cx="12" cy="9" r="6"/><path d="m8 14-2 8 6-3 6 3-2-8"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>, menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>, warning: <><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 17h.01"/></>,
  chip: <><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4M10 10h4v4h-4z"/></>,
  mouse: <><rect x="7" y="2" width="10" height="20" rx="5"/><path d="M12 2v7M7 9h10"/></>, keyboard: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M7 16h10"/></>,
  speaker: <><path d="M4 9h4l5-5v16l-5-5H4z"/><path d="M16 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></>, lamp: <><path d="M8 3h8l3 10H5L8 3Z"/><path d="M12 13v7M8 21h8"/></>, motor: <><circle cx="12" cy="12" r="9"/><path d="M8 16V8l8 8V8"/></>, usb: <><path d="M12 21V4M12 4l-3 3M12 4l3 3M5 10v5M19 10v5M5 10l-2-2M5 10l2-2M19 10l-2-2M19 10l2-2"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>, moon: <path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/>, more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
};

export function Icon({ name, size = 18, ...props }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}
