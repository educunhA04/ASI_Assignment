import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Records a single query-builder chain so tests can assert what the
 * approval engine wrote, and resolves it with a caller-supplied value.
 * `rpc(fn, args)` is recorded with `table = fn`, `op = "rpc"`, `payload = args`.
 */
export interface QueryCall {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete" | "rpc" | null;
  columns: string | null;
  payload: unknown;
  filters: [string, unknown][];
  single: boolean;
  ordered: boolean;
}

type Resolver = (call: QueryCall) => { data?: unknown; error?: unknown } | undefined;

export function createSupabaseMock(resolver: Resolver = () => ({ data: null, error: null })) {
  const calls: QueryCall[] = [];

  function newCall(table: string): QueryCall {
    const call: QueryCall = {
      table,
      op: null,
      columns: null,
      payload: null,
      filters: [],
      single: false,
      ordered: false,
    };
    calls.push(call);
    return call;
  }

  function builderFor(call: QueryCall) {
    const filter = (kind: string) => (col: string, val?: unknown) => {
      call.filters.push([kind === "eq" ? col : `${col}:${kind}`, val]);
      return builder;
    };

    const builder = {
      select(sel?: string) {
        call.op ??= "select";
        call.columns ??= sel ?? null;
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
      upsert(payload: unknown) {
        call.op = "upsert";
        call.payload = payload;
        return builder;
      },
      delete() {
        call.op = "delete";
        return builder;
      },
      eq: filter("eq"),
      in: filter("in"),
      is: filter("is"),
      lt: filter("lt"),
      gt: filter("gt"),
      order() {
        call.ordered = true;
        return builder;
      },
      limit() {
        return builder;
      },
      single() {
        call.single = true;
        return builder;
      },
      maybeSingle() {
        call.single = true;
        return builder;
      },
      then(onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) {
        const result = resolver(call) ?? { data: null, error: null };
        return Promise.resolve(result).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  const client = {
    from(table: string) {
      return builderFor(newCall(table));
    },
    rpc(fn: string, args?: unknown) {
      const call = newCall(fn);
      call.op = "rpc";
      call.payload = args ?? null;
      return builderFor(call);
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

export function findCall(calls: QueryCall[], table: string, op: QueryCall["op"]) {
  return calls.find((c) => c.table === table && c.op === op);
}

export function filterValue(call: QueryCall | undefined, col: string): unknown {
  return call?.filters.find(([c]) => c === col)?.[1];
}
