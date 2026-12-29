import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DB_SCHEMA } from 'src/Constants/DB_SCHEMA';
import { UserSchema } from 'src/MSA/User/entity/user.entity';
import { ImageModule } from '../imagez/image.module';
import { DraftController } from './draft.controller';
import { DraftSchema } from './draft.entity';
import { DraftService } from './draft.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DB_SCHEMA.DRAFT, schema: DraftSchema },
      { name: DB_SCHEMA.USER, schema: UserSchema },
    ]),
    ImageModule,
  ],
  controllers: [DraftController],
  providers: [DraftService],
})
export class DraftModule {}
