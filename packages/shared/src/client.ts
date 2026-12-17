/**
 * Typed API client built from the contract. Used by apps/web.
 *
 *   const api = createApiClient({ baseUrl: "" });
 *   const { videos } = await api.listVideos();
 *   const { clip } = await api.updateClip({ params: { id }, body: { title: "New" } });
 */
import { contract, type BodyOf, type EndpointName, type ParamsOf, type ResponseOf } from "./contract";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Args<N extends EndpointName> = ([ParamsOf<N>] extends [never] ? {} : { params: ParamsOf<N> }) &
  ([BodyOf<N>] extends [never] ? {} : { body: BodyOf<N> });

type ClientFn<N extends EndpointName> = keyof Args<N> extends never
  ? (args?: Args<N>) => Promise<ResponseOf<N>>
  : (args: Args<N>) => Promise<ResponseOf<N>>;

export type ApiClient = { [N in EndpointName]: ClientFn<N> };

export function buildPath(path: string, params?: Record<string, string>): string {
  return path.replace(/:(\w+)/g, (_, key: string) => {
    const value = params?.[key];
    if (value === undefined) throw new Error(`Missing path param "${key}" for ${path}`);
    return encodeURIComponent(value);
  });
}

export function createApiClient(opts: { baseUrl: string; fetch?: typeof fetch; headers?: () => Record<string, string> }): ApiClient {
  const doFetch = opts.fetch ?? fetch;
  const client = {} as Record<string, (args?: { params?: Record<string, string>; body?: unknown }) => Promise<unknown>>;

  for (const [name, ep] of Object.entries(contract)) {
    client[name] = async (args) => {
      const url = opts.baseUrl + buildPath(ep.path, args?.params);
      const hasBody = args?.body !== undefined;
      const res = await doFetch(url, {
        method: ep.method,
        credentials: "include",
        headers: { ...(hasBody ? { "content-type": "application/json" } : {}), ...opts.headers?.() },
        body: hasBody ? JSON.stringify(args.body) : undefined,
      });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
        throw new ApiError(res.status, err?.code ?? "unknown", err?.message ?? res.statusText);
      }
      return ep.response.parse(json);
    };
  }
  return client as unknown as ApiClient;
}
