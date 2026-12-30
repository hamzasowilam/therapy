/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_CRISIS_HOTLINE?: string;
  readonly VITE_CONTACT?: string;
  readonly VITE_HASH_ROUTER?: string;
}

// Custom properties are how a page asks a layout helper for different spacing.
declare namespace React {
  interface CSSProperties {
    [name: `--${string}`]: string | number;
  }
}
