import { createApiClient } from "@c4y/shared";

/** Typed client for every endpoint in packages/shared/src/contract.ts. */
export const api = createApiClient({ baseUrl: "" });
export { ApiError } from "@c4y/shared";
