import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IGoal extends Document {
  userId: Types.ObjectId;
  title: string;
  horizon: 'short' | 'long';
  targetDate?: string;
  progress: number;
  completed: boolean;
  createdAt: Date;
}

const goalSchema = new Schema<IGoal>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    horizon: { type: String, enum: ['short', 'long'], required: true },
    targetDate: { type: String },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    completed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const GoalModel = mongoose.model<IGoal>('Goal', goalSchema);
