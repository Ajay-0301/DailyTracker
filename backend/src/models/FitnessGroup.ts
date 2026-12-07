import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ISquadMemberSubdoc {
  userId: Types.ObjectId;
  id: string; // normalized lowercase email for frontend matching
  name: string;
  joinedAt: string;
}

export interface IFitnessPostSubdoc {
  id: string;
  authorId: string; // normalized lowercase email
  authorName: string;
  type: 'workout' | 'meal';
  title: string;
  details: string;
  date: string;
  photoDataUrl?: string;
  approvals: string[]; // member normalized emails
  createdAt: string;
}

export interface ISquadChatMessageSubdoc {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface IFitnessGroup extends Document {
  code: string;
  name: string;
  createdBy: Types.ObjectId;
  members: ISquadMemberSubdoc[];
  posts: IFitnessPostSubdoc[];
  messages: ISquadChatMessageSubdoc[];
  createdAt: Date;
}

const squadMemberSchema = new Schema<ISquadMemberSubdoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    id: { type: String, required: true },
    name: { type: String, required: true },
    joinedAt: { type: String, required: true },
  },
  { _id: false },
);

const fitnessPostSchema = new Schema<IFitnessPostSubdoc>(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    type: { type: String, enum: ['workout', 'meal'], required: true },
    title: { type: String, required: true },
    details: { type: String, default: '' },
    date: { type: String, required: true },
    photoDataUrl: { type: String },
    approvals: { type: [String], default: [] },
    createdAt: { type: String, required: true },
  },
  { _id: false },
);

const chatMessageSchema = new Schema<ISquadChatMessageSubdoc>(
  {
    id: { type: String, required: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { _id: false },
);

const fitnessGroupSchema = new Schema<IFitnessGroup>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [squadMemberSchema], default: [] },
    posts: { type: [fitnessPostSchema], default: [] },
    messages: { type: [chatMessageSchema], default: [] },
  },
  { timestamps: true },
);

fitnessGroupSchema.index({ 'members.id': 1 });

export const FitnessGroupModel = mongoose.model<IFitnessGroup>(
  'FitnessGroup',
  fitnessGroupSchema,
);
