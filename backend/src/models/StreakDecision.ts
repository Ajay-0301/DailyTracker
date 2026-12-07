import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IStreakDecision extends Document {
  userId: Types.ObjectId;
  date: string;
  consider: boolean;
}

const streakDecisionSchema = new Schema<IStreakDecision>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    consider: { type: Boolean, default: true },
  },
  { timestamps: true },
);

streakDecisionSchema.index({ userId: 1, date: 1 }, { unique: true });

export const StreakDecisionModel = mongoose.model<IStreakDecision>(
  'StreakDecision',
  streakDecisionSchema,
);
