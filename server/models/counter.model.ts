import { Schema } from "mongoose";
import { defineModel } from "./_define";

const schema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } }, { versionKey: false, strict: "throw" });

export const Counter = defineModel("Counter", schema);
