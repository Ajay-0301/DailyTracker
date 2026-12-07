import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IWaterLog extends Document {
  userId: Types.ObjectId;
  date: string;
  intakeMl: number;
}

const waterLogSchema = new Schema<IWaterLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    intakeMl: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

waterLogSchema.index({ userId: 1, date: 1 }, { unique: true });

export const WaterLogModel = mongoose.model<IWaterLog>('WaterLog', waterLogSchema);
