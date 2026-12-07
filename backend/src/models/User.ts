import mongoose, { Schema, type Document } from 'mongoose';

export interface IUserTimer {
  label: string;
  durationMinutes: number;
  endTimeMs: number | null;
  remainingMs: number;
  running: boolean;
}

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  waterGoalMl: number;
  waterUnit: 'ml' | 'L';
  timer: IUserTimer;
  createdAt: Date;
}

const timerSchema = new Schema<IUserTimer>(
  {
    label: { type: String, default: '' },
    durationMinutes: { type: Number, default: 25 },
    endTimeMs: { type: Number, default: null },
    remainingMs: { type: Number, default: 25 * 60 * 1000 },
    running: { type: Boolean, default: false },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    waterGoalMl: { type: Number, default: 2500, min: 100, max: 15000 },
    waterUnit: { type: String, enum: ['ml', 'L'], default: 'ml' },
    timer: { type: timerSchema, default: () => ({}) },
  },
  { timestamps: true },
);

export const UserModel = mongoose.model<IUser>('User', userSchema);
