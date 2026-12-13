/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OFFLINE_ONLY?: string;
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_SLOTS_ADDRESS?: string;
  readonly VITE_SLOTS_FROM_BLOCK?: string;
  readonly VITE_BEACON_ADDRESS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
