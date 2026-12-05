interface ImportMetaEnv {
  /** Local override for SHEET_ENDPOINT in src/config.ts (set in a git-ignored .env). */
  readonly PUBLIC_SHEET_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
