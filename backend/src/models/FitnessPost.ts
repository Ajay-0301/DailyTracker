import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IFitnessPost extends Document {
  groupId: Types.ObjectId;
  authorId: string; // normalized lowercase email
  authorName: string;
  type: 'workout' | 'meal';
  title: string;
  details: string;
  date: string;
  photoDataUrl?: string;
  approvals: string[];
  createdAt: Date;
}

const fitnessPostSchema = new Schema<IFitnessPost>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'FitnessGroup', required: true, index: true },
    authorId: { type: String, required: true, lowercase: true, trim: true },
    authorName: { type: String, required: true, trim: true },
    type: { type: String, enum: ['workout', 'meal'], required: true },
    title: { type: String, required: true, trim: true },
    details: { type: String, default: '' },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    photoDataUrl: { type: String },
    approvals: { type: [String], default: [] },
  },
  { timestamps: true },
);

fitnessPostSchema.index({ groupId: 1, createdAt: -1 });

export const FitnessPostModel = mongoose.model<IFitnessPost>('FitnessPost', fitnessPostSchema);
