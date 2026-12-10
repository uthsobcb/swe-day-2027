"use client";
import type { EventService } from "./contracts";
import { mockService } from "./mock";

/** Swap this for an HTTP implementation of EventService when the backend exists. */
export const api: EventService = mockService;
export { ServiceError } from "./mock";
export type * from "./contracts";
