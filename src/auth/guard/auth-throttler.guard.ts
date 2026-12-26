import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import type { Request } from "express";

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Request): Promise<string> {
    const clientIp = req.headers["cf-connecting-ip"];
    return Promise.resolve(
      typeof clientIp === "string" ? clientIp : (req.ip ?? "unknown"),
    );
  }
}
