import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { contract, type BodyOf, type EndpointName, type ParamsOf, type ResponseOf } from "@c4y/shared";

/** Throw from a handler to send `{ error: { code, message } }` with a status. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const notFound = (what = "Resource") => new HttpError(404, "not_found", `${what} not found`);
export const notImplemented = (what: string) => new HttpError(501, "not_implemented", `${what} is not built yet`);

type Handler<N extends EndpointName> = (
  input: { params: ParamsOf<N>; body: BodyOf<N> },
  req: FastifyRequest,
  reply: FastifyReply,
) => Promise<ResponseOf<N>>;

/**
 * Registers a route from the shared contract. Params and body are validated
 * with the contract's zod schemas, and the response is type-checked against it.
 */
export function route<N extends EndpointName>(app: FastifyInstance, name: N, handler: Handler<N>) {
  const ep = contract[name] as { method: string; path: string; params?: z.ZodType; body?: z.ZodType };
  app.route({
    method: ep.method as "GET",
    url: ep.path,
    handler: async (req, reply) => {
      const params = ep.params ? parseOr400(ep.params, req.params) : undefined;
      const body = ep.body ? parseOr400(ep.body, req.body ?? {}) : undefined;
      return handler({ params, body } as { params: ParamsOf<N>; body: BodyOf<N> }, req, reply);
    },
  });
}

function parseOr400(schema: z.ZodType, value: unknown) {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, "invalid_request", z.prettifyError(r.error));
  return r.data;
}
