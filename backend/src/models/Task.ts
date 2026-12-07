import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ITask extends Document {
  userId: Types.ObjectId;
  title: string;
  date: string;
  priority: 'standard' | 'tactical' | 'critical';
  category: 'Mission' | 'Training' | 'Work' | 'Personal';
  completed: boolean;
  createdAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    priority: { type: String, enum: ['standard', 'tactical', 'critical'], default: 'tactical' },
    category: { type: String, enum: ['Mission', 'Training', 'Work', 'Personal'], default: 'Mission' },
    completed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

taskSchema.index({ userId: 1, date: 1 });

export const TaskModel = mongoose.model<ITask>('Task', taskSchema);
