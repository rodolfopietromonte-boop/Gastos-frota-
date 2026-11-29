declare module 'sql.js' {
  export interface SqlValueMap {
    [key: string]: string | number | Uint8Array | null;
  }

  export interface Statement {
    bind(values?: unknown[] | SqlValueMap): boolean;
    step(): boolean;
    getAsObject(params?: unknown[]): Record<string, unknown>;
    free(): boolean;
  }

  export interface Database {
    run(sql: string, params?: unknown[] | SqlValueMap): Database;
    prepare(sql: string, params?: unknown[] | SqlValueMap): Statement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }

  export default function initSqlJs(config?: {
    locateFile?: (file: string) => string;
  }): Promise<SqlJsStatic>;
}
