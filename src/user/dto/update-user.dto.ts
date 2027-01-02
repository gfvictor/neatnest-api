import { IsBoolean, IsEmail } from "class-validator";
import {
  IsName,
  IsOmittable,
} from "@neatnest/common/decorators/validation.decorator";

export class UpdateUserDto {
  @IsOmittable()
  @IsName()
  name?: string;

  @IsOmittable()
  @IsEmail()
  email?: string;

  @IsOmittable()
  @IsBoolean()
  homeUse?: boolean;

  @IsOmittable()
  @IsBoolean()
  workUse?: boolean;
}
