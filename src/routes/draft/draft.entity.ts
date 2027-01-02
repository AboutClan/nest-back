import { Schema } from 'mongoose';

export const DRAFT_BOARDS = [
  '홍보게시판',
  '자유게시판',
  '취업·진로',
  '유학·교환학생',
  '음식·맛집',
] as const;

export interface IDraftContent {
  board: string;
  school: string;
  time: string;
  title: string;
  body: string;
  images: string[];
}

export interface IDraftVersion extends IDraftContent {
  at: Date;
  by: 'owner' | 'client';
}

export interface IDraft extends IDraftContent {
  code: string;
  versions: IDraftVersion[];
  confirmedAt?: Date | null;
  confirmations?: Date[];
  createdAt?: Date;
  updatedAt?: Date;
}

const content = {
  board: { type: String, default: DRAFT_BOARDS[0] },
  school: { type: String, default: '연합' },
  time: { type: String, default: '' },
  title: { type: String, default: '' },
  body: { type: String, default: '' },
  images: { type: [String], default: [] },
};

const DraftVersionSchema = new Schema<IDraftVersion>(
  {
    ...content,
    at: { type: Date, required: true },
    by: { type: String, enum: ['owner', 'client'], required: true },
  },
  { _id: false },
);

export const DraftSchema = new Schema<IDraft>(
  {
    code: { type: String, required: true, unique: true, index: true },
    ...content,
    versions: { type: [DraftVersionSchema], default: [] },
    confirmedAt: { type: Date, default: null },
    confirmations: { type: [Date], default: [] },
  },
  { timestamps: true },
);
