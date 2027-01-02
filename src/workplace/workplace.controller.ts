import { Controller, Get, Post, Delete, Req, UseGuards } from "@nestjs/common";
import { WorkplaceService } from "./workplace.service";
import { JwtAuthGuard } from "../auth/guard/jwt-auth.guard";
import { RolesGuard } from "../auth/guard/roles.guard";
import { Roles } from "../auth/decorator/roles.decorator";
import { UserRequest } from "../common/interfaces/user-request";

@Controller("workplace")
@UseGuards(JwtAuthGuard)
export class WorkplaceController {
  constructor(private readonly workplaceService: WorkplaceService) {}

  @Post("create")
  async createWorkplace(@Req() req: UserRequest) {
    return this.workplaceService.createForUser(req.user.id);
  }

  @Get()
  async getWorkplace(@Req() req: UserRequest) {
    return this.workplaceService.findByUserId(req.user.id);
  }

  @Delete()
  @UseGuards(RolesGuard)
  @Roles("ADMIN")
  async deleteWorkplace(@Req() req: UserRequest) {
    return this.workplaceService.remove(req.user.id);
  }
}
