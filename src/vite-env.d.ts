/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the AssetFlow API, including the /api prefix. */
  readonly VITE_API_BASE_URL?: string;
  /** Explicit opt-in; requires a same-origin /copilot-api reverse proxy. */
  readonly VITE_COPILOT_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
