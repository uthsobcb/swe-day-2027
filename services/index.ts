"use client";
import type { EventService } from "./contracts";
import { mockService } from "@/services/mock";
import { httpService } from "./http";
import { DEMO_MODE } from "@/lib/demo-mode";

/** Demo builds use the in-browser fictional store; every other build talks to /api/v1. */
export const api: EventService = DEMO_MODE ? mockService : httpService;
export { ServiceError } from "./errors";
export type * from "./contracts";
