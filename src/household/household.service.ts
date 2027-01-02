import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { findPhotos } from "../common/utils/find-photos";

@Injectable()
export class HouseholdService {
  constructor(
    private prisma: PrismaService,
    private storageService: StorageService,
  ) {}

  async findByUserId(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { householdId: true },
    });

    if (!user?.householdId)
      throw new NotFoundException("Household not found for this user");

    return this.prisma.household.findUnique({
      where: { id: user.householdId },
    });
  }

  async findOneById(id: string) {
    const household = await this.prisma.household.findUnique({ where: { id } });
    if (!household) throw new NotFoundException("Household not found");

    return household;
  }

  async remove(userId: string) {
    const household = await this.findByUserId(userId);
    if (!household) throw new NotFoundException("Household not found");

    const photos = await findPhotos(this.prisma, {
      room: { householdId: household.id },
    });
    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { householdId: household.id },
        data: { householdId: null },
      }),
      this.prisma.household.delete({ where: { id: household.id } }),
    ]);
    await this.storageService.deleteFilesByUrl(photos);

    return { message: "Household successfully deleted" };
  }
}
