import { Equals, IsInt, IsOptional, IsString } from "class-validator";
import {
  IsName,
  IsOmittable,
} from "@neatnest/common/decorators/validation.decorator";

export class UpdateContainerDto {
  @IsOmittable()
  @IsName()
  name?: string;

  @IsInt()
  @IsOptional()
  number?: number | null;

  @IsOmittable()
  @Equals(null)
  image?: null;

  @IsString()
  @IsOptional()
  roomId?: string;

  @IsString()
  @IsOptional()
  sectionId?: string;
}
