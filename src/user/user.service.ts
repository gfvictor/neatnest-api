import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { UpdateUserDto } from "./dto/update-user.dto";
import { Role } from "@prisma/client";

@Injectable()
export class UserService {
  constructor(
    private prisma: PrismaService,
    private storageService: StorageService,
  ) {}

  private async findUserOrThrow(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  async findAll() {
    return this.prisma.user.findMany();
  }

  async findOne(id: string) {
    return this.findUserOrThrow(id);
  }

  async update(id: string, { email: newEmail, ...data }: UpdateUserDto) {
    await this.findUserOrThrow(id);

    const email = newEmail?.trim().toLowerCase();
    if (email) {
      const owner = await this.prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, NOT: { id } },
      });
      if (owner) throw new ConflictException("E-mail already registered");
    }

    return this.prisma.user.update({
      where: { id },
      data: { ...data, email },
    });
  }

  async updateRole(userId: string, role: Role) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { role },
    });
  }

  async uploadUserAvatar(
    userId: string,
    userRole: string,
    fileBuffer: Buffer,
    mimetype: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user) throw new NotFoundException("User not found");

    const fileName = `user-${userId}.webp`;
    const avatarUrl = await this.storageService.uploadFile(
      fileBuffer,
      fileName,
      "avatars",
      mimetype,
      userId,
      userRole,
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: avatarUrl },
    });
    await this.storageService.deleteFileByUrl(user.avatar);

    return { message: "Avatar updated successfully", avatarUrl };
  }

  async delete(id: string) {
    await this.findUserOrThrow(id);
    await this.prisma.user.delete({ where: { id } });

    return { message: "User successfully deleted" };
  }
}
