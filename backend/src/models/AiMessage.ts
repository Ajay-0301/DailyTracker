import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IAiMealSuggestion {
  title: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  details?: string;
}

export interface IAiMessage extends Document {
  userId: Types.ObjectId;
  role: 'user' | 'assistant';
  text: string;
  imageDataUrl?: string;
  mealSuggestion?: IAiMealSuggestion;
  createdAt: Date;
}

const aiMessageSchema = new Schema<IAiMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    text: { type: String, default: '' },
    imageDataUrl: { type: String },
    mealSuggestion: {
      title: { type: String, trim: true },
      calories: { type: Number },
      proteinG: { type: Number },
      carbsG: { type: Number },
      fatG: { type: Number },
      details: { type: String, trim: true },
    },
  },
  { timestamps: true },
);

aiMessageSchema.index({ userId: 1, createdAt: 1 });

export const AiMessageModel = mongoose.model<IAiMessage>('AiMessage', aiMessageSchema);
