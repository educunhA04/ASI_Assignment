import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Records a single query-builder chain so tests can assert what the
 * approval engine wrote, and resolves it with a caller-supplied value.
 */
export interface QueryCall {
  table: string;
  op: "select" | "insert" | "update" | null;
  payload: unknown;
  filters: [string, unknown][];
  single: boolean;
  ordered: boolean;
}

type Resolver = (call: QueryCall) => { data?: unknown; error?: unknown } | undefined;

export function createSupabaseMock(resolver: Resolver = () => ({ data: null, error: null })) {
  const calls: QueryCall[] = [];

  const client = {
    from(table: string) {
      const call: QueryCall = {
        table,
        op: null,
        payload: null,
        filters: [],
        single: false,
        ordered: false,
      };
      calls.push(call);

      const builder = {
        select(_sel?: string) {
          call.op ??= "select";
          return builder;
        },
        insert(payload: unknown) {
          call.op = "insert";
          call.payload = payload;
          return builder;
        },
        update(payload: unknown) {
          call.op = "update";
          call.payload = payload;
          return builder;
        },
        eq(col: string, val: unknown) {
          call.filters.push([col, val]);
          return builder;
        },
        order() {
          call.ordered = true;
          return builder;
        },
        single() {
          call.single = true;
          return builder;
        },
        then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
          const result = resolver(call) ?? { data: null, error: null };
          return Promise.resolve(result).then(onFulfilled, onRejected);
        },
      };

      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

export function findCall(calls: QueryCall[], table: string, op: QueryCall["op"]) {
  return calls.find((c) => c.table === table && c.op === op);
}
