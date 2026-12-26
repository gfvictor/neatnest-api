import {
  Body,
  Controller,
  HttpCode,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RefreshDto } from "./dto/refresh.dto";
import { RegisterDto } from "./dto/register.dto";
import { AuthThrottlerGuard } from "./guard/auth-throttler.guard";
import { SignupGuard } from "./guard/signup.guard";

@Controller("auth")
@UsePipes(new ValidationPipe({ whitelist: true }))
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("login")
  @HttpCode(200)
  @UseGuards(AuthThrottlerGuard)
  login(@Body() data: LoginDto) {
    return this.authService.login(data.email, data.password);
  }

  @Post("register")
  @UseGuards(AuthThrottlerGuard, SignupGuard)
  register(@Body() data: RegisterDto) {
    return this.authService.register(data);
  }

  @Post("refresh")
  @HttpCode(200)
  refresh(@Body() data: RefreshDto) {
    return this.authService.refresh(data.refreshToken);
  }

  @Post("logout")
  @HttpCode(204)
  logout(@Body() data: RefreshDto) {
    return this.authService.logout(data.refreshToken);
  }
}
