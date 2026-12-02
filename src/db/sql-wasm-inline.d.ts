declare module 'sql.js/dist/sql-wasm-inline.js' {
  import type { SqlJsConfig, SqlJsStatic } from 'sql.js';
  /** sql.js with the WebAssembly binary inlined, so no .wasm file needs hosting. */
  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}
