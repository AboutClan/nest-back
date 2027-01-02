import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { Public } from 'src/decorator/Public';
import { DraftStaffGuard } from './draft-staff.guard';
import { DraftService } from './draft.service';

@ApiTags('draft')
@Controller('draft')
export class DraftController {
  constructor(private readonly draftService: DraftService) {}

  @Post()
  @UseGuards(DraftStaffGuard)
  create(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.draftService.create(body, authorization);
  }

  @Get()
  @UseGuards(DraftStaffGuard)
  list(@Headers('authorization') authorization?: string) {
    return this.draftService.list(authorization);
  }

  @Public()
  @Get(':code')
  get(@Param('code') code: string) {
    return this.draftService.get(code);
  }

  @Public()
  @Get(':code/file')
  async file(
    @Param('code') code: string,
    @Query('src') src: string,
    @Res() res: Response,
  ) {
    const { buffer, type } = await this.draftService.imageFile(code, src);
    res.set('Content-Type', type);
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  }

  @Public()
  @Post(':code/confirm')
  confirm(@Param('code') code: string) {
    return this.draftService.confirm(code);
  }

  @Public()
  @Put(':code')
  update(
    @Param('code') code: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.draftService.update(code, body, authorization);
  }

  @Post(':code/images')
  @UseGuards(DraftStaffGuard)
  @UseInterceptors(
    FilesInterceptor('images', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  addImages(
    @Param('code') code: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Headers('authorization') authorization?: string,
  ) {
    return this.draftService.addImages(code, files, authorization);
  }

  @Delete(':code/images/:index')
  @UseGuards(DraftStaffGuard)
  removeImage(
    @Param('code') code: string,
    @Param('index', ParseIntPipe) index: number,
    @Headers('authorization') authorization?: string,
  ) {
    return this.draftService.removeImage(code, index, authorization);
  }
}
