import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ISquadMemberSubdoc {
  userId: Types.ObjectId;
  id: string; // normalized lowercase email
  name: string;
  joinedAt: string;
}

export interface IFitnessGroup extends Document {
  code: string;
  name: string;
  createdBy: Types.ObjectId;
  members: ISquadMemberSubdoc[];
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

const fitnessGroupSchema = new Schema<IFitnessGroup>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [squadMemberSchema], default: [] },
  },
  { timestamps: true },
);

fitnessGroupSchema.index({ 'members.id': 1 });

export const FitnessGroupModel = mongoose.model<IFitnessGroup>(
  'FitnessGroup',
  fitnessGroupSchema,
);
