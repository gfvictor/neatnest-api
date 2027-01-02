import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { CreateContainerDto } from "./dto/create-container.dto";
import { UpdateContainerDto } from "./dto/update-container.dto";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { validateContainerAccess } from "../common/utils/validate-container-access";
import { findPhotos } from "../common/utils/find-photos";
import { filterByText, placeNames } from "../common/utils/match-text";
import { User, Prisma } from "@prisma/client";
import { ListContainersDto } from "./dto/list-containers.dto";

@Injectable()
export class ContainerService {
  constructor(
    private prisma: PrismaService,
    private storageService: StorageService,
  ) {}

  async findWithFilters(user: User, { roomId, sectionId }: ListContainersDto) {
    if (!user.householdId && !user.workplaceId) {
      throw new ForbiddenException(
        "User does not belong to a household or workplace",
      );
    }

    const accessConditions: Prisma.ContainerWhereInput[] = [];
    if (user.householdId)
      accessConditions.push({ room: { householdId: user.householdId } });
    if (user.workplaceId)
      accessConditions.push({ section: { workplaceId: user.workplaceId } });

    const containers = await this.prisma.container.findMany({
      where: { roomId, sectionId, OR: accessConditions },
      include: {
        _count: { select: { objects: true } },
        objects: {
          select: { name: true },
          orderBy: { createdAt: "desc" },
          take: 3,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return containers.map(({ _count, objects, ...container }) => ({
      ...container,
      objectCount: _count.objects,
      preview: objects.map((object) => object.name),
    }));
  }

  async findOneById(user: User, containerId: string) {
    await validateContainerAccess(this.prisma, user, containerId);

    const container = await this.prisma.container.findUnique({
      where: { id: containerId },
      include: {
        objects: true,
        room: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
    });

    if (!container) {
      throw new BadRequestException("Container not found");
    }

    return {
      ...container,
      roomId: container.roomId ?? container.room?.id ?? null,
      sectionId: container.sectionId ?? container.section?.id ?? null,
    };
  }

  async searchForGlobal(
    searchTerm: string,
    accessConditions: Prisma.ContainerWhereInput[],
  ) {
    const containers = await this.prisma.container.findMany({
      where: { OR: accessConditions, deletedAt: null },
      include: {
        room: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
    });

    return filterByText(containers, searchTerm, placeNames);
  }

  private async checkLocation(
    user: User,
    { roomId, sectionId }: Pick<UpdateContainerDto, "roomId" | "sectionId">,
  ) {
    if (roomId && sectionId)
      throw new BadRequestException(
        "A container cannot belong to both a room and a section at the same time",
      );

    if (roomId) {
      const room = await this.prisma.room.findUnique({
        where: { id: roomId },
        select: { householdId: true },
      });

      if (!room) throw new BadRequestException("Room not found");
      if (room.householdId !== user.householdId)
        throw new ForbiddenException("User does not belong to this household");
    }

    if (sectionId) {
      const section = await this.prisma.section.findUnique({
        where: { id: sectionId },
        select: { workplaceId: true },
      });

      if (!section) throw new BadRequestException("Section not found");
      if (section.workplaceId !== user.workplaceId)
        throw new ForbiddenException("User does not belong to this workplace");
    }
  }

  async create(user: User, data: CreateContainerDto) {
    await this.checkLocation(user, data);

    return this.prisma.container.create({
      data: {
        name: data.name,
        number: data.number,
        roomId: data.roomId ?? null,
        sectionId: data.sectionId ?? null,
      },
    });
  }

  async uploadContainerImage(
    user: User,
    containerId: string,
    fileBuffer: Buffer,
    mimetype: string,
    userId: string,
    userRole: string,
  ) {
    const container = await this.findOneById(user, containerId);

    const filePath = `containers/${containerId}-${Date.now()}.webp`;
    const imageUrl = await this.storageService.uploadFile(
      fileBuffer,
      filePath,
      "containers",
      mimetype,
      userId,
      userRole,
    );

    const updated = await this.prisma.container.update({
      where: { id: containerId },
      data: { image: imageUrl },
    });
    await this.storageService.deleteFileByUrl(container.image);

    return updated;
  }

  async update(
    user: User,
    containerId: string,
    { roomId, sectionId, ...data }: UpdateContainerDto,
  ) {
    const container = await this.findOneById(user, containerId);
    await this.checkLocation(user, { roomId, sectionId });

    const updated = await this.prisma.container.update({
      where: { id: containerId },
      data: {
        ...data,
        ...(roomId ? { roomId, sectionId: null } : {}),
        ...(sectionId ? { sectionId, roomId: null } : {}),
      },
    });
    if (data.image === null)
      await this.storageService.deleteFileByUrl(container.image);

    return updated;
  }

  async remove(user: User, containerId: string) {
    await this.findOneById(user, containerId);
    const photos = await findPhotos(this.prisma, { id: containerId });
    await this.prisma.container.delete({ where: { id: containerId } });
    await this.storageService.deleteFilesByUrl(photos);

    return { message: "Container successfully deleted" };
  }
}
