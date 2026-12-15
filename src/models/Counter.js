import mongoose from "mongoose";

/**
 * Atomic named counters. Used for auto-generated, collision-free identifiers
 * (employee IDs per school, institution short-code sequences...).
 */
const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

export default mongoose.models.Counter || mongoose.model("Counter", counterSchema);
