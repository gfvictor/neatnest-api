import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { findPhotos } from "../common/utils/find-photos";

@Injectable()
export class WorkplaceService {
  constructor(
    private prisma: PrismaService,
    private storageService: StorageService,
  ) {}

  async createForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { workplaceId: true },
    });

    if (user?.workplaceId)
      throw new BadRequestException("User already has a workplace");

    const { workplace } = await this.prisma.user.update({
      where: { id: userId },
      data: { workUse: true, workplace: { create: {} } },
      select: { workplace: true },
    });

    return workplace;
  }

  async findByUserId(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { workplaceId: true },
    });

    if (!user?.workplaceId)
      throw new NotFoundException("Workplace not found for this user");

    return this.prisma.workplace.findUnique({
      where: { id: user.workplaceId },
    });
  }

  async remove(userId: string) {
    const workplace = await this.findByUserId(userId);
    if (!workplace) throw new NotFoundException("Workplace not found");

    const photos = await findPhotos(this.prisma, {
      section: { workplaceId: workplace.id },
    });
    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { workplaceId: workplace.id },
        data: { workplaceId: null },
      }),
      this.prisma.workplace.delete({ where: { id: workplace.id } }),
    ]);
    await this.storageService.deleteFilesByUrl(photos);

    return { message: "Workplace successfully deleted" };
  }
}
