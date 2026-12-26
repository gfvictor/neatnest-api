import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { User } from "@prisma/client";
import { createHash, randomBytes, randomUUID } from "crypto";
import { JwtPayload } from "../common/interfaces/jwt-payload.interface";
import { PrismaService } from "../prisma/prisma.service";
import { RegisterDto } from "./dto/register.dto";
import { hashPassword, verifyPassword } from "./password";

const SESSION_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly decoyHash = hashPassword(randomUUID());

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string): Promise<AuthTokens> {
    const user = await this.findByEmail(email);
    const hash = user?.credential?.passwordHash;
    const matches = await verifyPassword(
      password,
      hash ?? (await this.decoyHash),
    );

    if (!user || !hash || !matches || user.deletedAt) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return this.openSession(user);
  }

  async register(data: RegisterDto): Promise<AuthTokens> {
    if (await this.findByEmail(data.email)) {
      throw new ConflictException("E-mail already registered");
    }

    const passwordHash = await hashPassword(data.password);
    const user = await this.prisma.user.create({
      data: {
        id: randomUUID(),
        name: data.name,
        email: data.email.trim().toLowerCase(),
        household: { create: {} },
        workplace: { create: {} },
        credential: { create: { passwordHash } },
      },
    });

    return this.openSession(user);
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
      include: { user: true },
    });

    if (!session || session.expiresAt <= new Date() || session.user.deletedAt) {
      throw new UnauthorizedException("Session expired");
    }

    await this.prisma.session.updateMany({
      where: { id: session.id },
      data: { expiresAt: this.sessionExpiry() },
    });

    return { accessToken: this.signAccessToken(session.user), refreshToken };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { tokenHash: this.hashToken(refreshToken) },
    });
  }

  async setPassword(email: string, password: string): Promise<User> {
    const user = await this.findByEmail(email);
    if (!user) throw new NotFoundException("User not found");

    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction([
      this.prisma.credential.upsert({
        where: { userId: user.id },
        create: { userId: user.id, passwordHash },
        update: { passwordHash },
      }),
      this.prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);

    return user;
  }

  private findByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      include: { credential: true },
    });
  }

  private async openSession(user: User): Promise<AuthTokens> {
    const refreshToken = randomBytes(32).toString("base64url");

    await this.prisma.session.deleteMany({
      where: { userId: user.id, expiresAt: { lte: new Date() } },
    });
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: this.sessionExpiry(),
      },
    });

    return { accessToken: this.signAccessToken(user), refreshToken };
  }

  private signAccessToken(user: User): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    return this.jwtService.sign(payload);
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private sessionExpiry(): Date {
    return new Date(Date.now() + SESSION_LIFETIME_MS);
  }
}
