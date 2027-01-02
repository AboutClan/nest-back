import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes, randomInt } from 'crypto';
import { Model } from 'mongoose';
import { decode } from 'next-auth/jwt';
import { z } from 'zod';
import { DB_SCHEMA } from 'src/Constants/DB_SCHEMA';
import { AppError } from 'src/errors/AppError';
import { IUser } from 'src/MSA/User/entity/user.entity';
import ImageService from '../imagez/image.service';
import { DRAFT_BOARDS, IDraft, IDraftContent } from './draft.entity';

const ADMIN_UIDS = ['2259633694', '3224546232'];
const MAX_VERSIONS = 50;
const MAX_IMAGES = 10;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export const DraftFieldsSchema = z.object({
  board: z.enum(DRAFT_BOARDS),
  school: z.string().trim().min(1).max(30),
  time: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/)
    .default(''),
  title: z.string().max(300).default(''),
  body: z.string().max(20000).default(''),
});

type DraftFields = z.infer<typeof DraftFieldsSchema>;
const FIELD_KEYS = Object.keys(
  DraftFieldsSchema.shape,
) as (keyof DraftFields)[];

@Injectable()
export class DraftService {
  constructor(
    @InjectModel(DB_SCHEMA.DRAFT) private readonly draftModel: Model<IDraft>,
    @InjectModel(DB_SCHEMA.USER) private readonly userModel: Model<IUser>,
    private readonly imageService: ImageService,
  ) {}

  async isStaff(authorization?: string) {
    const token = authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim()
      : '';
    if (!token || token === 'undefined') return false;
    try {
      const decoded = await decode({ token, secret: process.env.JWT_TOKEN });
      if (!decoded) return false;
      if (ADMIN_UIDS.includes(String(decoded.uid))) return true;
      const user = await this.userModel.findById(decoded.id, 'role').lean();
      return user?.role === 'manager' || user?.role === 'previliged';
    } catch {
      return false;
    }
  }

  private async assertStaff(authorization?: string) {
    if (!(await this.isStaff(authorization))) {
      throw new AppError('운영진 계정으로 로그인해야 합니다.', 403);
    }
  }

  private parseFields(input: unknown): DraftFields {
    const parsed = DraftFieldsSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError('원고 형식이 올바르지 않습니다.', 400);
    return parsed.data;
  }

  private newCode() {
    let code = '';
    for (let i = 0; i < 10; i++)
      code += CODE_CHARS[randomInt(CODE_CHARS.length)];
    return code;
  }

  private snapshot(doc: IDraftContent, by: 'owner' | 'client') {
    const { board, school, time, title, body, images } = doc;
    return {
      board,
      school,
      time,
      title,
      body,
      images: [...images],
      at: new Date(),
      by,
    };
  }

  private async findOrThrow(code: string) {
    const draft = await this.draftModel.findOne({ code });
    if (!draft) throw new AppError('원고를 찾을 수 없습니다.', 404);
    return draft;
  }

  private present(draft: IDraft) {
    const {
      code,
      board,
      school,
      time,
      title,
      body,
      images,
      versions,
      updatedAt,
      confirmedAt,
      confirmations,
    } = draft;
    return {
      code,
      board,
      school,
      time,
      title,
      body,
      images,
      versions,
      updatedAt,
      confirmedAt: confirmedAt ?? null,
      confirmations: confirmations ?? [],
    };
  }

  private pushVersion(draft: IDraft, by: 'owner' | 'client') {
    draft.versions.push(this.snapshot(draft, by));
    if (draft.versions.length > MAX_VERSIONS) {
      draft.versions.splice(1, draft.versions.length - MAX_VERSIONS);
    }
  }

  async create(input: unknown, authorization?: string) {
    await this.assertStaff(authorization);
    const fields = this.parseFields(input);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = this.newCode();
      if (await this.draftModel.exists({ code })) continue;
      const draft = new this.draftModel({ code, ...fields, images: [] });
      this.pushVersion(draft, 'owner');
      await draft.save();
      return this.present(draft.toObject());
    }
    throw new AppError(
      '원고 링크를 만들지 못했습니다. 다시 시도해 주세요.',
      500,
    );
  }

  async list(authorization?: string) {
    await this.assertStaff(authorization);
    const drafts = await this.draftModel
      .find(
        {},
        {
          code: 1,
          title: 1,
          updatedAt: 1,
          confirmedAt: 1,
          versions: { $slice: -1 },
        },
      )
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();
    return drafts.map((draft) => {
      const last = draft.versions[draft.versions.length - 1];
      return {
        code: draft.code,
        title: draft.title,
        lastBy: last?.by ?? 'owner',
        lastAt: last?.at ?? draft.updatedAt,
        confirmedAt: draft.confirmedAt ?? null,
      };
    });
  }

  async get(code: string) {
    const draft = await this.draftModel.findOne({ code }).lean();
    if (!draft) throw new AppError('원고를 찾을 수 없습니다.', 404);
    return this.present(draft);
  }

  async imageFile(code: string, src: string) {
    const pathOf = (url: string) => {
      try {
        return new URL(url).pathname;
      } catch {
        return '';
      }
    };
    const want = pathOf(src);
    const draft = await this.draftModel
      .findOne({ code }, 'images versions.images')
      .lean();
    const all = draft
      ? [...draft.images, ...draft.versions.flatMap((v) => v.images)]
      : [];
    const hit = want && all.find((url) => pathOf(url) === want);
    if (!hit) throw new AppError('이미지를 찾을 수 없습니다.', 404);
    const res = await fetch(hit, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new AppError('이미지를 불러오지 못했습니다.', 502);
    const buffer = Buffer.from(await res.arrayBuffer());
    const head = buffer.subarray(0, 12).toString('latin1');
    const type = head.startsWith('\x89PNG')
      ? 'image/png'
      : head.startsWith('GIF8')
        ? 'image/gif'
        : head.startsWith('RIFF') && head.slice(8) === 'WEBP'
          ? 'image/webp'
          : 'image/jpeg';
    return { buffer, type };
  }

  async update(code: string, input: unknown, authorization?: string) {
    const fields = this.parseFields(input);
    const draft = await this.findOrThrow(code);
    const changed = FIELD_KEYS.some((key) => draft[key] !== fields[key]);
    if (changed) {
      Object.assign(draft, fields);
      const by = (await this.isStaff(authorization)) ? 'owner' : 'client';
      this.pushVersion(draft, by);
      // 의뢰주가 확인 뒤에 내용을 바꾸면 확인이 풀린다. 운영자 저장은 확인을 그대로 둔다.
      if (by === 'client') draft.confirmedAt = null;
      await draft.save();
    }
    return this.present(draft.toObject());
  }

  // 의뢰주의 "이대로 확인 완료". 저장된 최신 판 기준이며, 이미 확인된 상태면 그대로 돌려준다.
  async confirm(code: string) {
    const draft = await this.findOrThrow(code);
    if (!draft.confirmedAt) {
      const now = new Date();
      draft.confirmedAt = now;
      draft.confirmations = [...(draft.confirmations ?? []), now].slice(
        -MAX_VERSIONS,
      );
      await draft.save();
    }
    return this.present(draft.toObject());
  }

  async addImages(
    code: string,
    files: Express.Multer.File[],
    authorization?: string,
  ) {
    await this.assertStaff(authorization);
    const draft = await this.findOrThrow(code);
    const images = (files || []).filter((file) =>
      file.mimetype?.startsWith('image/'),
    );
    if (!images.length) throw new AppError('이미지 파일이 없습니다.', 400);
    if (draft.images.length + images.length > MAX_IMAGES) {
      throw new AppError(`이미지는 ${MAX_IMAGES}장까지 넣을 수 있습니다.`, 400);
    }
    for (const file of images) {
      const url = await this.imageService.uploadSingleImage(
        `draft/${code}/${randomBytes(6).toString('hex')}`,
        file.buffer,
      );
      draft.images.push(url);
    }
    this.pushVersion(draft, 'owner');
    await draft.save();
    return this.present(draft.toObject());
  }

  async removeImage(code: string, index: number, authorization?: string) {
    await this.assertStaff(authorization);
    const draft = await this.findOrThrow(code);
    if (!Number.isInteger(index) || index < 0 || index >= draft.images.length) {
      throw new AppError('지울 이미지를 찾을 수 없습니다.', 400);
    }
    draft.images.splice(index, 1);
    this.pushVersion(draft, 'owner');
    await draft.save();
    return this.present(draft.toObject());
  }
}
