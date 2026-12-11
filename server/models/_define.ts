import mongoose, { type InferSchemaType, type Model, type Schema } from "mongoose";

/** Reuses the compiled model across dev hot reloads (avoids OverwriteModelError). */
export function defineModel<S extends Schema>(name: string, schema: S) {
  return (mongoose.models[name] ?? mongoose.model(name, schema)) as Model<InferSchemaType<S>>;
}

/** Schema options shared by every collection. */
export const base = { timestamps: true, strict: "throw", versionKey: "__v" } as const;
