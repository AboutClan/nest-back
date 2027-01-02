import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { AppError } from 'src/errors/AppError';
import { DraftService } from './draft.service';

// 파일 업로드 인터셉터보다 먼저 운영진인지 확인해, 권한 없는 요청이 파일을 메모리에 올리지 못하게 한다.
@Injectable()
export class DraftStaffGuard implements CanActivate {
  constructor(private readonly draftService: DraftService) {}

  async canActivate(context: ExecutionContext) {
    const request: Request = context.switchToHttp().getRequest();
    if (await this.draftService.isStaff(request.headers.authorization)) {
      return true;
    }
    throw new AppError('운영진 계정으로 로그인해야 합니다.', 403);
  }
}
