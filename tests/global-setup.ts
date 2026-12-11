import type { TestProject } from "vitest/node";

/**
 * Integration tests need a replica set (transactions). Uses MONGODB_TEST_URI when given
 * (e.g. a docker `mongod --replSet rs0`), otherwise starts an in-memory single-node replica set.
 */
export default async function setup(project: TestProject) {
  if (process.env.MONGODB_TEST_URI) {
    project.provide("mongoUri", process.env.MONGODB_TEST_URI);
    return;
  }
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  project.provide("mongoUri", rs.getUri());
  return () => rs.stop();
}

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
