import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IFitnessMessage extends Document {
  groupId: Types.ObjectId;
  senderId: string;
  senderName: string;
  text: string;
  timeLabel: string;
  editedAt?: Date;
  createdAt: Date;
}

const fitnessMessageSchema = new Schema<IFitnessMessage>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'FitnessGroup', required: true, index: true },
    senderId: { type: String, required: true, lowercase: true, trim: true },
    senderName: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true },
    timeLabel: { type: String, required: true },
    editedAt: { type: Date },
  },
  { timestamps: true },
);

fitnessMessageSchema.index({ groupId: 1, createdAt: 1 });

export const FitnessMessageModel = mongoose.model<IFitnessMessage>(
  'FitnessMessage',
  fitnessMessageSchema,
);
