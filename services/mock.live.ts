import type { EventService } from "./contracts";

/** Swapped in for services/mock.ts by next.config.ts in live builds: the demo service never ships. */
export const mockService = null as unknown as EventService;
